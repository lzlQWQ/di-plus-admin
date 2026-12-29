<template>
  <section v-if="available.length && approval(kind)">
    <a-form class="query-form" :model="query" @finish="search">
      <a-row class="query-form-row">
        <a-form-item class="query-form-item">
          <a-select :value="kind" aria-label="单据类型" :options="available" style="width: 160px" @update:value="choose" />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-input v-model:value.trim="query.keyword" placeholder="单号或关键字" aria-label="单号或关键字" :maxlength="120" allow-clear />
        </a-form-item>
        <FilterPins />
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit" :loading="loading"><SearchOutlined />查询</a-button>
            <a-button @click="reset"><ReloadOutlined />重置</a-button>
            <a-button v-if="searchable.length" type="link" :aria-expanded="expanded" @click="expanded = !expanded">
              动态筛选{{ activeCount ? '（' + activeCount + '）' : '' }}<UpOutlined v-if="expanded" /><DownOutlined v-else />
            </a-button>
          </a-space>
        </a-form-item>
      </a-row>
      <FieldFilters v-show="expanded" inline-pins @change="query.extensionFilter = $event" />
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button type="primary" :disabled="loading || !list.single" @click="list.open(list.single)">打开原单</a-button>
          <a-button v-if="access.visible()" :disabled="loading || !list.single" @click="panel?.showModal(list.single)">审批记录与办理</a-button>
          <CompanyTools ref="company" :module="kind" :columns="columns" :rows="rows" :unsaved="loading" embedded inline-values @changed="load" />
          <span>请先打开原单核对内容。{{ access.visible() ? '审批记录中可办理、抄送和重试。' : '' }}</span>
        </div>
        <div class="table-setting-block">
          <TableOperator :key="columnKey" :model-value="columns" :table-id="tableIds[kind]" :refresh="load" @update:model-value="setColumns" />
        </div>
      </div>
      <a-alert v-if="failed" type="error" show-icon message="审批待办加载失败，请重新查询" />
      <a-empty v-else-if="!(company?.arranged ?? columns).length" description="请在列设置中恢复已隐藏的列" />
      <RecordTable
        v-else
        v-bind="list.table"
        :data-source="rows"
        :columns="company?.arranged ?? columns"
        row-key="id"
        size="small"
        :query="query"
        bordered
        :loading="loading"
        :scroll="{ x: 'max-content' }"
        :pagination="false"
        @query-change="search"
      >
        <template #bodyCell="{ column, text, record }">
          <a v-if="column.dataIndex === 'orderNo' && text" @click.stop="list.open(record)" @dblclick.stop>{{ text }}</a>
          <a-tag v-else-if="column.dataIndex === 'status' && text === 'SUBMITTED'" color="gold">已提交</a-tag>
          <a-tag v-else-if="column.dataIndex === 'status' && text === 'DRAFT'" color="gold">待审核</a-tag>
          <template v-else-if="baseKeys.has(column.dataIndex)">{{ text ?? '—' }}</template>
        </template>
        <template #emptyText>暂无待审核的{{ kinds[kind].title }}</template>
      </RecordTable>
      <div class="query-table-page">
        <span>已选 {{ list.selected.length }} 条</span>
        <a-pagination
          :current="query.pageNum"
          :page-size="query.pageSize"
          :total="total"
          :disabled="loading"
          show-less-items
          show-size-changer
          show-quick-jumper
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          @change="page"
        />
      </div>
    </a-card>
    <ApprovalPanel v-if="access.visible()" ref="panel" :kind="kind" @reload-list="load" />
  </section>
</template>
<script setup lang="ts">
  import { computed, ref, reactive, watch, onActivated, onBeforeUnmount } from 'vue';
  import { useRouter } from 'vue-router';
  import { SearchOutlined, ReloadOutlined, DownOutlined, UpOutlined } from '@ant-design/icons-vue';
  import { kinds, orderApi, type Kind, type Order } from '/@/api/business/order/order-api';
  import type { PageParamModel } from '/@/api/base-model/page-param-model';
  import { approvalAccess, taskAccess } from '/@/api/business/tasks/tasks-model';
  import ApprovalPanel from '/@/views/business/tasks/components/approval-panel.vue';
  import { modules } from '/@/components/business/design/modules';
  import { provideDesign } from '/@/components/business/design/page-design';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import FieldFilters from '/@/components/business/design/field-filters.vue';
  import FilterPins from '/@/components/business/design/filter-pins.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  const user = useUserStore(),
    { approval, approvals } = taskAccess(user);
  const router = useRouter();
  const available = computed(() => approvals().map((value) => ({ value, label: kinds[value].title })));
  // 父级按来源重新挂载，动态列、已用条件与个人设置不能跨单据串用。
  const { kind } = defineProps<{ kind: Kind }>();
  const access = approvalAccess(user, kind);
  const panel = ref<InstanceType<typeof ApprovalPanel>>();
  const emit = defineEmits<{ change: [kind: Kind] }>();
  const tableIds = {
    productionOrder: TABLE_ID_CONST.BUSINESS.ORDER_TASK_APPROVAL,
    fabricPurchase: TABLE_ID_CONST.BUSINESS.ORDER_TASK_FABRIC_PURCHASE_APPROVAL,
    accessoryPurchase: TABLE_ID_CONST.BUSINESS.ORDER_TASK_ACCESSORY_PURCHASE_APPROVAL,
    fabricRequisition: TABLE_ID_CONST.BUSINESS.ORDER_TASK_FABRIC_REQUISITION_APPROVAL,
    accessoryRequisition: TABLE_ID_CONST.BUSINESS.ORDER_TASK_ACCESSORY_REQUISITION_APPROVAL,
  };
  function choose(value: Kind) {
    if (available.value.some((option) => option.value === value)) emit('change', value);
  }
  const { searchable, filters, schema, activeCount } = provideDesign(kind, true);
  const company = ref<InstanceType<typeof CompanyTools>>(),
    expanded = ref(false);
  const query = reactive<PageParamModel & { keyword: string; extensionFilter?: string }>({ keyword: '', pageNum: 1, pageSize: PAGE_SIZE });
  const rows = ref<Order[]>([]),
    total = ref(0),
    loading = ref(false),
    failed = ref(false),
    applied = ref<{ keyword: string; extensionFilter?: string }>({ keyword: '' });
  const fields = [
    ['orderNo', '单号'],
    ['status', '状态'],
    ['orderDate', '开单日期'],
    ['deliveryDate', '交货日期'],
    ['createByName', '创建人', 'createBy'],
    ['createTime', '创建时间'],
  ];
  const base = computed(() =>
    fields
      .filter(([key, , field]) => user.canViewField(kind, field || key))
      .map(([dataIndex, title]) => ({
        dataIndex,
        title,
        width: dataIndex === 'orderNo' ? 220 : 168,
        ellipsis: true,
        headerQuery: ['orderNo', 'orderDate', 'deliveryDate', 'createTime'].includes(dataIndex) ? true : 'resize',
      }))
  );
  const baseKeys = computed(() => new Set(base.value.map((col) => col.dataIndex)));
  const columnKey = computed(() => kind + ':' + [...baseKeys.value].join(','));
  const columns = ref([...base.value]);
  function setColumns(next: typeof columns.value) {
    columns.value = permittedColumns(next, (col) => baseKeys.value.has(col.dataIndex));
    const allowed = new Set(columns.value.filter((col) => col.headerQuery === true).map((col) => col.dataIndex));
    const count = query.headerFilters?.length;
    const removeSort = query.headerSort && !allowed.has(query.headerSort.field);
    query.headerFilters = query.headerFilters?.filter((filter) => allowed.has(filter.field));
    if (removeSort) query.headerSort = undefined;
    if (removeSort || count !== query.headerFilters?.length) search();
  }
  const list = useRecordList<Order>(() => rows.value, {
    disabled: () => loading.value || !approval(kind),
    open: (row) => {
      if (row.id && (row.status === 'DRAFT' || row.status === 'SUBMITTED') && approval(kind) && rows.value.includes(row))
        return router.push({ path: modules[kind].path, query: { usageId: row.id } });
    },
  });
  let generation = 0;
  function reset() {
    query.keyword = '';
    filters.value = {};
    expanded.value = false;
    query.extensionFilter = undefined;
    query.headerSort = undefined;
    query.headerFilters = undefined;
    search();
  }
  function search() {
    query.pageNum = 1;
    applied.value = { keyword: query.keyword, extensionFilter: query.extensionFilter };
    void load();
  }
  function page(num: number, size: number) {
    query.pageNum = query.pageSize === size ? num : 1;
    query.pageSize = size;
    void load();
  }
  async function load() {
    const token = ++generation,
      session = captureSession();
    list.clear();
    list.locate(undefined);
    if (!approval(kind)) {
      loading.value = false;
      return;
    }
    loading.value = true;
    failed.value = false;
    try {
      const { data } = await orderApi(kind).page({ ...query, ...applied.value, status: kind === 'productionOrder' ? 'DRAFT' : undefined, approvalOnly: true });
      if (token !== generation || !isCurrentSession(session) || !approval(kind)) return;
      total.value = Number(data.total);
      const last = Math.max(1, Math.ceil(total.value / query.pageSize));
      if (query.pageNum > last) {
        query.pageNum = last;
        await load();
        return;
      }
      rows.value = data.list;
    } catch {
      if (token !== generation || !isCurrentSession(session)) return;
      failed.value = true;
      rows.value = [];
      total.value = 0;
    } finally {
      if (token === generation) loading.value = false;
    }
  }
  watch(
    [() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, available, columnKey],
    () => {
      rows.value = [];
      total.value = 0;
      columns.value = [...base.value];
      reset();
    },
    { immediate: true }
  );
  watch(PAGE_SIZE_OPTIONS, () => {
    query.pageSize = PAGE_SIZE;
    search();
  });
  watch(
    () => schema.value?.revision,
    (next, previous) => {
      if (previous != null && next !== previous) reset();
    }
  );
  onActivated(() => {
    if (!loading.value) void load();
  });
  onBeforeUnmount(() => {
    generation++;
  });
</script>
