<template>
  <div>
    <div class="table-btn-block">
      <div class="table-operate-block">
        <a-button :disabled="!list.single || loading" @click="list.open(list.single)">详情</a-button>
        <a-button :disabled="loading" @click="reset">重置</a-button>
      </div>
      <div class="table-setting-block">
        <TableOperator
          :key="signature"
          :model-value="columns"
          :table-id="tableId"
          :refresh="load"
          :show-fullscreen="false"
          @update:model-value="changeColumns"
          @columns-state="referenceSettingsChanged"
        />
      </div>
    </div>
    <a-alert v-if="failed" type="error" message="历史单据加载失败，请刷新重试" show-icon />
    <a-empty v-else-if="!columns.length" description="无可见列" />
    <RecordTable
      v-else
      :columns="personalListColumns"
      :data-source="rows"
      row-key="id"
      :loading="loading"
      size="small"
      bordered
      :pagination="false"
      :scroll="{ x: 'max-content' }"
      :query="query"
      v-bind="list.table"
      @query-change="search"
    >
      <template #bodyCell="{ column, text }">
        <span v-if="column.dataIndex === 'status'">{{ statusLabel(text) }}</span>
      </template>
    </RecordTable>
    <div v-if="!failed" class="query-table-page">
      <span class="record-count">已选 {{ list.selected.length }} 条</span>
      <a-pagination
        :current="query.pageNum"
        :page-size="query.pageSize"
        :total="total"
        :page-size-options="PAGE_SIZE_OPTIONS"
        show-size-changer
        show-quick-jumper
        :show-total="showTableTotal"
        @change="paginate"
      />
    </div>
    <BidForm v-if="kind === 'bid' && opened" ref="bid" reference-only />
    <OrderForm v-if="kind !== 'bid' && opened" ref="order" :kind="kind" reference-only />
  </div>
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { ref, shallowRef, computed, watch, nextTick, onBeforeUnmount } from 'vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import OrderForm from '/@/components/business/order/form.vue';
  import BidForm from '/@/views/business/srm/bid/form.vue';
  import { canReference } from '/@/components/business/partner/reference';
  import { kinds, orderApi, workflow, type Order } from '/@/api/business/order/order-api';
  import { bidApi } from '/@/api/business/srm/bid/bid-api';
  import { bidAccess, type BidVO, type Status } from '/@/api/business/srm/bid/bid-model';
  import { SRM_BID_STATUS_ENUM } from '/@/constants/business/srm/bid/bid-const';
  import type { PageParamModel } from '/@/api/base-model/page-param-model';
  import type { Id } from '/@/types/id';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';

  const props = defineProps<{ archiveId: Id; kind: 'fabricPurchase' | 'accessoryPurchase' | 'bid' }>();
  const user = useUserStore();
  const kind = props.kind;
  const resource = kind === 'bid' ? 'srmBid' : kind;
  const tableId =
    kind === 'bid'
      ? TABLE_ID_CONST.SRM.MATERIAL_BID
      : kind === 'fabricPurchase'
      ? TABLE_ID_CONST.SRM.MATERIAL_PURCHASE_FABRIC
      : TABLE_ID_CONST.SRM.MATERIAL_PURCHASE_ACCESSORY;
  const fields =
    kind === 'bid'
      ? [
          ['bidNo', '询价单号'],
          ['teamName', '组别'],
          ['status', '状态'],
          ['createTime', '提交时间'],
        ]
      : [
          ['orderNo', '采购单号'],
          ['status', '状态'],
          ['orderDate', '采购日期'],
          ['deliveryDate', '交货日期'],
        ];
  const permitted = computed(
    () =>
      canReference('supplier') &&
      (kind === 'bid' ? bidAccess(user).comparable() : user.hasPermission(kinds[kind].perm + ':query') && user.canViewField(kind, 'partyId'))
  );
  const allowed = computed(() =>
    fields
      .filter(([key]) => permitted.value && user.canViewField(resource, key))
      .map(([dataIndex, title]) => ({ dataIndex, title, width: dataIndex.endsWith('No') || dataIndex === 'createTime' ? 200 : 140 }))
  );
  const columns = ref<TableColumn[]>([]);
  const signature = computed(() => allowed.value.map(({ dataIndex }) => dataIndex).join('|'));
  function changeColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (column) => allowed.value.some((c) => c.dataIndex === column.dataIndex));
  }
  const query = ref<PageParamModel>({ pageNum: 1, pageSize: PAGE_SIZE });
  const rows = shallowRef<Array<BidVO | Order>>([]);
  // 供方档案中引用的历史单据按其主键查看当前扩展，不用供方 ID 或单号替代单据主键。
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, undefined, () => visibleColumns.value,
  );
  const referenced = useReferenceFields<BidVO | Order>({
    source: resource, label: kind === 'bid' ? '当前询价单' : '当前采购单', slot: 'materialSupplyHistory',
    rows: () => rows.value, refreshKey: () => rows.value, id: (row) => row.id, view: 'list',
    enabled: () => !!props.archiveId && permitted.value && referenceVisible(kind === 'bid' ? 'bidNo' : 'orderNo') &&
      !loading.value && !failed.value,
  });
  const visibleColumns = computed(() => [
    ...columns.value, ...referenced.columns.value.map((column) => ({ ...column, headerQuery: 'resize' as const })),
  ]);
  const total = ref(0);
  const loading = ref(false);
  const failed = ref(false);
  const opened = ref(false);
  const order = ref<InstanceType<typeof OrderForm>>();
  const bid = ref<InstanceType<typeof BidForm>>();
  const session = captureSession();
  const list = useRecordList(() => rows.value, {
    disabled: () => loading.value,
    beforeLeave: leave,
    open: async (row) => {
      if (!row.id) return;
      opened.value = true;
      await nextTick();
      if (!isCurrentSession(session) || !permitted.value) return;
      if (kind === 'bid') await bid.value?.showModal(row.id);
      else await order.value?.start({ id: row.id });
    },
  });
  function statusLabel(text?: string) {
    if (!text) return '—';
    return kind === 'bid' ? SRM_BID_STATUS_ENUM[text as Status]?.desc ?? '—' : workflow(kind).statusNames[text] ?? '—';
  }
  async function leave() {
    if (bid.value?.isOpen) return bid.value.requestClose();
    return !order.value?.open || !!(await order.value.leave());
  }
  let sequence = 0;
  onBeforeUnmount(() => {
    sequence++;
  });
  async function load() {
    const ticket = ++sequence;
    const valid = () => ticket === sequence && isCurrentSession(session);
    rows.value = [];
    failed.value = false;
    loading.value = true;
    try {
      if (!props.archiveId || !allowed.value.length || !valid()) return;
      const { data } =
        kind === 'bid'
          ? await bidApi.page({ ...query.value, archiveId: props.archiveId })
          : await orderApi(kind).page({ ...query.value, partyId: props.archiveId });
      if (!valid() || !permitted.value) return;
      rows.value = data.list;
      total.value = data.total;
    } catch (error) {
      if (valid()) {
        failed.value = true;
        errorReporter.captureError(error);
      }
    } finally {
      if (valid()) loading.value = false;
    }
  }
  function paginate(pageNum: number, pageSize: number) {
    Object.assign(query.value, { pageNum, pageSize });
    return load();
  }
  function search() {
    return paginate(1, query.value.pageSize);
  }
  function reset() {
    query.value = { pageNum: 1, pageSize: query.value.pageSize };
    return load();
  }
  watch(
    signature,
    () => {
      columns.value = [...allowed.value];
      total.value = 0;
      void reset();
    },
    { immediate: true }
  );
  defineExpose({ leave });
</script>
