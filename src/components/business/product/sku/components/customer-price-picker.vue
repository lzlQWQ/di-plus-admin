<template>
  <RecordPanel v-model:open="open" :dirty="false" :dialog-width="1040" title="选择货品规格" @close="cancel">
    <a-form class="query-form" :model="query" :disabled="loading" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="view('itemCode')" class="query-form-item" label="款号">
          <a-input v-model:value.trim="query.keyword" placeholder="输入款号" :maxlength="160" allow-clear style="width: 144px" />
        </a-form-item>
        <a-form-item v-for="key in dimensions" :key="key" class="query-form-item" :label="labels[key]">
          <a-input v-model:value.trim="query[key]" placeholder="精确匹配" :maxlength="160" allow-clear style="width: 106px" />
        </a-form-item>
        <a-form-item v-if="view('barcode')" class="query-form-item" label="条码">
          <a-input v-model:value.trim="query.barcode" placeholder="扫描或输入完整条码" :maxlength="160" allow-clear style="width: 176px" />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space>
            <a-button type="primary" html-type="submit">查询</a-button>
            <a-button @click="reset">重置</a-button>
          </a-space>
        </a-form-item>
      </a-row>
    </a-form>
    <div class="table-btn-block">
      <div class="table-operate-block">双击规格直接选用</div>
      <div class="table-setting-block">
        <TableOperator
          :key="columnKey"
          :model-value="columns"
          :show-fullscreen="false"
          :table-id="tableId"
          :refresh="refresh"
          @update:model-value="setColumns"
          @columns-state="referenceSettingsChanged"
        />
      </div>
    </div>
    <a-alert v-if="failed" type="error" message="规格加载失败，请刷新重试" show-icon />
    <a-empty v-else-if="!columns.length" description="请在列设置中恢复已隐藏的列" />
    <RecordTable v-else-if="open" :columns="personalListColumns" :data-source="rows" :query="query" :custom-row="list.customRow"
      :loading="loading" size="small" bordered :pagination="false" row-key="skuId" :scroll="{ x: 'max-content' }" @query-change="search" />
    <div v-if="!failed" class="query-table-page">
      <span class="record-count">已选 {{ list.current ? 1 : 0 }} 条</span>
      <a-pagination :current="query.pageNum" :page-size="query.pageSize" :page-size-options="PAGE_SIZE_OPTIONS" :total="total"
        :show-total="showTableTotal" show-size-changer show-quick-jumper show-less-items @change="pageChange" />
    </div>
    <template #footer>
      <a-space style="margin-right: auto">
        <a-button @click="cancel">取消</a-button>
        <a-button type="primary" :disabled="!list.current || loading" @click="choose(list.current)">确定</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { useStandardSources } from '/@/components/business/product/sku/standard-sources';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { customerPriceApi, type PriceKind, type PriceSku, type PriceSkuQuery } from '/@/api/business/product/price/customer-price-api';
  import { dropHiddenPriceHeaders, customerPriceAccess, labels, skuFields, validSkuVersion } from '/@/components/business/product/sku/customer-price-access';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';

  const props = defineProps<{ kind: PriceKind }>();
  const emit = defineEmits<{ choose: [option: PriceSku] }>();
  const { view, missing } = customerPriceAccess(props.kind, useUserStore());
  const dimensions = computed(() => (['colorName', 'sizeName'] as const).filter(view));
  const open = ref(false);
  const loading = ref(false);
  const failed = ref(false);
  const total = ref(0);
  const rows = shallowRef<(PriceSku & { skuId: Id })[]>([]);
  const list = useRecordList(() => rows.value, { key: (row) => row.skuId, disabled: () => loading.value, open: choose });
  const tableId = props.kind === 'customer' ? TABLE_ID_CONST.BUSINESS.SKU_CUSTOMER_PRICE_PICKER : TABLE_ID_CONST.BUSINESS.SKU_TIER_PRICE_PICKER;
  const baseColumns = computed(() => skuFields.filter(view).map((key) => ({
    dataIndex: key, title: labels[key], headerQuery: true, width: key === 'barcode' || key.startsWith('item') ? 174 : 124, ellipsis: true,
  })));
  const columnKey = computed(() => baseColumns.value.map((col) => col.dataIndex).join(','));
  const columns = ref<TableColumn[]>(baseColumns.value);
  function setColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (col) => baseColumns.value.some((base) => base.dataIndex === col.dataIndex));
    if (!columns.value.length) list.locate(undefined);
    if (dropHiddenPriceHeaders(query.value, columns.value) && open.value) search();
  }
  watch(columnKey, () => {
    setColumns(baseColumns.value);
    if (open.value) cancel();
  });
  const query = ref<PriceSkuQuery>({ pageNum: 1, pageSize: PAGE_SIZE });
  let applied = { ...query.value };
  let sequence = 0;

  function cancel() {
    sequence++;
    loading.value = false;
    open.value = false;
    rows.value = [];
    list.locate(undefined);
  }
  function choose(row?: PriceSku) {
    if (!row?.skuId || missing().length || !open.value || loading.value) return;
    if (!validSkuVersion(row.skuVersion)) return message.warning('无法核对规格版本，请刷新后重新选择');
    emit('choose', row);
    cancel();
  }
  function showModal() {
    if (missing().length || open.value) return;
    open.value = true;
    reset();
  }
  function reset() {
    query.value = { pageNum: 1, pageSize: query.value.pageSize };
    search();
  }
  function search() {
    query.value.pageNum = 1;
    applied = { ...query.value };
    void refresh();
  }
  function pageChange(page: number, pageSize: number) {
    const pageNum = pageSize === applied.pageSize ? page : 1;
    Object.assign(query.value, { pageNum, pageSize });
    applied = { ...applied, pageNum, pageSize };
    void refresh();
  }
  async function refresh() {
    if (missing().length || !open.value) return;
    list.locate(undefined);
    const token = ++sequence;
    const session = captureSession();
    loading.value = true;
    failed.value = false;
    try {
      const { data } = await customerPriceApi.candidates(applied);
      if (token !== sequence || !isCurrentSession(session) || missing().length) return;
      rows.value = data.list.filter((row): row is PriceSku & { skuId: Id } => !!row.skuId);
      total.value = data.total;
    } catch (error) {
      if (token !== sequence || !isCurrentSession(session) || isStaleSessionError(error)) return;
      rows.value = [];
      failed.value = true;
      errorReporter.captureError(error);
    } finally {
      if (token === sequence) loading.value = false;
    }
  }
  onBeforeUnmount(cancel);
  defineExpose({ showModal });

  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, undefined, () => [...columns.value, ...sourceFields.value, ...standardFields.value],
  );
  const { columns: sourceFields } = useReferenceFields({
    source: 'productPrice', label: '价格规格', slot: 'skuId',
    rows: () => rows.value, refreshKey: () => rows.value, id: (row) => row.skuId,
    enabled: () => open.value && view('skuId') && view('itemCode') && referenceVisible('itemCode') && !loading.value && !failed.value,
  });

  const { columns: standardFields } = useStandardSources<PriceSku>({
    rows: () => rows.value, read: field => view(field) && referenceVisible(field), ids: (row) => row,
    refreshKey: () => rows.value,
    enabled: () => open.value && view('skuId') && view('itemCode') && !loading.value && !failed.value,
  });
</script>
