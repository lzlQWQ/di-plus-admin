<template>
  <div v-if="can('query')" class="product-catalog sku-catalog">
    <a-form class="query-form" :model="query" :disabled="locked" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-for="key in searchKeys" :key="key" :label="labels[key]" class="query-form-item">
          <a-input v-model:value.trim="query[key]" allow-clear :placeholder="'输入' + labels[key]" :maxlength="key === 'barcode' ? barcodeMaxLength.barcode : key === 'itemName' ? 200 : 160"
            :style="{ width: price && key === 'itemCode' ? '220px' : key === 'barcode' ? '190px' : '132px' }" />
        </a-form-item>
        <a-form-item v-if="view('disabledFlag')" label="规格状态" class="query-form-item">
          <BooleanSelect v-model:value="query.disabledFlag" true-label="停用" false-label="启用" placeholder="全部" :disabled="locked" />
        </a-form-item>
        <a-form-item v-if="view('priceApprovedFlag')" label="价格审核" class="query-form-item">
          <BooleanSelect v-model:value="query.priceApprovedFlag" true-label="已审核" false-label="未审核" placeholder="全部" :disabled="locked" />
        </a-form-item>
        <a-form-item v-if="price && periods.every(view)" label="有效日期" class="query-form-item">
          <a-date-picker v-model:value="query.effectiveDate" value-format="YYYY-MM-DD" placeholder="当日有效" />
        </a-form-item>
        <a-form-item v-if="view('barcodeApprovedFlag')" label="条码审核" class="query-form-item">
          <BooleanSelect v-model:value="query.barcodeApprovedFlag" true-label="已审核" false-label="未审核" placeholder="全部" :disabled="locked" />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit"><template #icon><SearchOutlined /></template>查询</a-button>
            <a-button @click="reset"><template #icon><ReloadOutlined /></template>重置</a-button>
            <a-button v-if="moreKeys.length" type="link" :aria-expanded="expanded" @click="expanded = !expanded">
              {{ expanded ? '收起' : '更多筛选' }}{{ extraCount ? ' (' + extraCount + ')' : '' }}
            </a-button>
            <QuickFilter :module="module" :value="query.extensionFilter" @apply="applyFilter" />
          </a-space>
        </a-form-item>
      </a-row>
      <a-row v-if="expanded && moreKeys.length" class="query-form-row">
        <a-form-item v-for="key in moreKeys" :key="key" :label="labels[key]" class="query-form-item">
          <a-input v-model:value.trim="query[key]" allow-clear :placeholder="'输入' + labels[key]" :maxlength="barcodeMaxLength[key]" style="width: 164px" />
        </a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="can('add')" type="primary" :disabled="locked" @click="create">
            <template #icon><PlusOutlined /></template>新建
          </a-button>
          <a-button :disabled="locked || !list.single" @click="list.open(list.single)">详情</a-button>
          <a-button v-if="canBatch" :disabled="locked || !list.targets.length" @click="openBatchPrices">批量调价</a-button>
          <a-button v-if="canQuote" :disabled="locked || !list.single" @click="openQuote">派工计价</a-button>
          <a-button v-for="action in visibleActions" :key="action" :disabled="locked || !selected(action).length" @click="batch(action)">
            {{ actions[action] }}
          </a-button>
          <a-button v-if="can('export')" v-privilege="prefix + 'export'" :disabled="locked || failed" :loading="exporting" @click="download">导出</a-button>
          <CompanyTools ref="tools" :module="module" :columns="columns" :rows="rows" :targets="list.targets" inline-values />
        </div>
        <div class="table-setting-block">
          <TableOperator
            :key="signature"
            :table-id="tableId"
            :model-value="columns"
            :refresh="requestRefresh"
            @update:model-value="changeColumns"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>
      <a-alert v-if="failed" type="error" message="加载失败，请刷新重试" show-icon />
      <RecordTable v-else v-bind="list.table" :columns="personalListColumns" :data-source="rows" :loading="loading" :query="query"
        :pin-leading="price ? priceIdentity : undefined" :pagination="false" row-key="id" size="small" bordered :scroll="{ x: 'max-content' }" @query-change="search">
        <template #bodyCell="{ column, text }">
          <span v-if="price && column.dataIndex === 'itemCode'" style="white-space: normal; overflow-wrap: anywhere">{{ text }}</span>
          <template v-else-if="column.dataIndex === 'disabledFlag'">
            <a-tag v-if="typeof text === 'boolean'" :color="text ? 'default' : 'success'">{{ text ? '停用' : '启用' }}</a-tag><span v-else>—</span>
          </template>
          <template v-else-if="column.dataIndex === 'priceApprovedFlag' || column.dataIndex === 'barcodeApprovedFlag'">
            <a-tag v-if="typeof text === 'boolean'" :color="text ? 'success' : 'warning'">{{ text ? '已审核' : '未审核' }}</a-tag><span v-else>—</span>
          </template>
          <span v-else-if="amounts.includes(column.dataIndex)" style="white-space: normal; overflow-wrap: anywhere; font-variant-numeric: tabular-nums">
            {{ displayDecimal(text) }}
          </span>
        </template>
      </RecordTable>
      <div v-if="!failed" class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination :current="query.pageNum" :page-size="query.pageSize" :total="total" :page-size-options="PAGE_SIZE_OPTIONS" :show-total="showTableTotal"
          show-size-changer show-quick-jumper show-less-items @change="pageChange" />
      </div>
    </a-card>
    <BatchPrices v-if="batchRows.length" :rows="batchRows" :reload-rows="reloadBatchRows" @close="batchRows = []" @reload-list="refresh" />
    <DispatchCharge v-if="quoteRow && canQuote" :row="quoteRow" :label="label(quoteRow)" @close="quoteRow = undefined" />
    <SkuForm ref="form" :module="module" :navigation="list.navigation" @reload-list="saved" />
  </div>
  <a-result v-else status="403" title="需要本页查询权、款号查询权和货品规格查看权" />
</template>

<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { useStandardSources } from '/@/components/business/product/sku/standard-sources';
  import { computed, defineAsyncComponent, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
  import { PlusOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons-vue';
  import { message } from 'ant-design-vue';
  import { productBarcodeApi } from '/@/api/business/product/barcode/barcode-api';
  import { productPriceApi } from '/@/api/business/product/price/price-api';
  import { barcodeMaxLength, amounts, barcodeDetails, filters, labels, periods, type SkuAction, type SkuModule, type SkuQuery, type SkuRecord } from '/@/api/business/product/sku-model';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import { actions, skuAccess } from '/@/components/business/product/sku/access';
  import { useUsageLink } from '/@/components/business/product/usage-link';
  import BatchPrices from '/@/components/business/product/sku/components/batch-prices.vue';
  import DispatchCharge from '/@/components/business/product/sku/components/dispatch-charge.vue';
  import SkuForm from '/@/components/business/product/sku/form.vue';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import { runRecordBatch, useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { displayDecimal } from '/@/lib/decimal';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import '/@/components/business/product/catalog.less';

  const CompanyTools = defineAsyncComponent(() => import('/@/components/business/design/company-tools.vue'));
  const tools = shallowRef<InstanceType<typeof CompanyTools>>();
  const { module, activate } = defineProps<{ module: SkuModule; activate?: () => Promise<boolean> }>();
  const user = useUserStore();
  const { can, view, label, price, prefix, missing, eligible, allowed, write, locked: rowLock } = skuAccess(module, user);
  const api = price ? productPriceApi : productBarcodeApi;
  const tableId = price ? TABLE_ID_CONST.BUSINESS.PRODUCT_PRICE : TABLE_ID_CONST.BUSINESS.PRODUCT_BARCODE;
  const searchKeys = computed(() => filters.filter(view));
  const expanded = ref(false);
  const moreKeys = computed(() => barcodeDetails.filter(view));
  const extraCount = computed(() => moreKeys.value.filter((key) => !!query.value[key]).length);
  const visibleActions = computed(() => (Object.keys(actions) as SkuAction[]).filter(allowed));
  const priceIdentity = ['itemCode', 'colorName', 'sizeName'] as const;
  const priceWidths: Record<string, number> = { itemCode: 202, colorName: 126, sizeName: 114, itemName: 220 };
  function columnWidth(key: string) {
    if (price && priceWidths[key]) return priceWidths[key];
    if (key.endsWith('Price')) return 132;
    return key === 'barcode' ? 200 : key.endsWith('Time') || key.startsWith('item') ? 174 : 138;
  }
  const base = computed(() => {
    const leading = price
      ? [...priceIdentity, ...amounts, 'itemName', 'barcode', 'subItemCode'] as const
      : ['itemCode', 'barcode', 'subItemCode', 'itemName', 'colorName', 'sizeName'] as const;
    const keys = [...leading, 'brandName', 'disabledFlag', 'barcodeApprovedFlag', 'priceApprovedFlag', ...(price ? periods : []),
      'subItemName', 'brandItemCode', 'oldBarcode', 'externalBarcode',
      ...(!price ? ['barcodeApproverName', 'barcodeApproveTime'] as const : []), 'createTime', 'updateTime'] as const;
    return keys.filter(view).map((key) => ({
      title: labels[key], dataIndex: key, width: columnWidth(key),
      headerQuery: key !== 'barcodeApproverName' && key !== 'barcodeApproveTime',
      ellipsis: !(price && (key === 'itemCode' || key.endsWith('Price'))), align: key.endsWith('Price') ? 'right' : 'left',
    }));
  });
  const signature = computed(() => base.value.map((c) => c.dataIndex).join(','));
  const columns = ref<TableColumn[]>([]);
  function changeColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (c) => base.value.some((col) => col.dataIndex === c.dataIndex));
  }

  const rows = shallowRef<SkuRecord[]>([]);
  const total = ref(0);
  const loading = ref(false);
  const failed = ref(false);
  const busy = ref(false);
  const exporting = ref(false);
  const asking = ref(false);
  const batchRows = shallowRef<SkuRecord[]>([]);
  const quoteRow = shallowRef<SkuRecord>();
  const canQuote = computed(() => price && can('query') && ['product:priceRatio:query', 'product:priceRatio:quote', 'basic:warehouse:query', 'product:category:query']
    .every((key) => user.hasPermission(key)) && view('outPrice') && view('itemId') && view('priceApprovedFlag') && view('disabledFlag') && periods.every(view)
    && ['multiple', 'state', 'warehouseId', 'categoryId', 'dispatchType', 'effectiveDate', 'minQty', 'maxQty', 'basePrice', 'adjustPrice', 'amount', 'quantity', 'skuId']
      .every((field) => user.canViewField('productPriceRatio', field)) && user.canViewField('basicWarehouse', 'name') && user.canViewField('productCategory', 'name')
    && user.canViewField('productItem', 'categoryId') && user.canViewField('productItem', 'disabledFlag'));
  const canBatch = computed(() => price && can('query') && can('batchUpdate') && amounts.some((key) => write(key, false)));
  const form = shallowRef<InstanceType<typeof SkuForm>>();
  const locked = computed(() => !!quoteRow.value || batchRows.value.length > 0 || !can('query') || loading.value || asking.value || busy.value || exporting.value || !!form.value?.saving);
  const query = ref<SkuQuery>({ pageNum: 1, pageSize: PAGE_SIZE });
  let applied: SkuQuery = { ...query.value };
  let sequence = 0;
  let pending: Promise<void> | undefined;
  const list = useRecordList(() => rows.value, {
    disabled: () => locked.value,
    isOpen: () => !!form.value?.open,
    open: (row) => form.value?.showModal(row),
    beforeLeave: (row): Promise<boolean> | boolean => form.value?.open && list.current?.id === row.id ? false : leave(),
  });
  async function leave() {
    if (locked.value) return false;
    if (!form.value?.open) return true;
    asking.value = true;
    const session = captureSession();
    try {
      if (!(await form.value.requestClose())) return false;
      await pending;
      return isCurrentSession(session) && can('query') && !busy.value;
    } finally {
      asking.value = false;
    }
  }
  async function refresh(): Promise<void> {
    if (!can('query')) return;
    const token = ++sequence;
    const session = captureSession();
    loading.value = true;
    failed.value = false;
    try {
      const { data } = await api.page(applied);
      if (token !== sequence || !isCurrentSession(session) || !can('query')) return;
      const last = Math.max(1, Math.ceil(data.total / applied.pageSize));
      if (applied.pageNum > last) {
        query.value.pageNum = last;
        applied = { ...applied, pageNum: last };
        return await refresh();
      }
      total.value = data.total;
      rows.value = data.list;
    } catch (error) {
      if (token !== sequence || !isCurrentSession(session) || isStaleSessionError(error)) return;
      failed.value = true;
      rows.value = [];
      total.value = 0;
      errorReporter.captureError(error);
    } finally {
      if (token === sequence) loading.value = false;
    }
  }
  async function requestRefresh() {
    if (await leave()) await refresh();
  }
  function applyFilter(value?: string) {
    query.value.extensionFilter = value;
    // 默认筛选可能晚于首屏请求到达。让新条件替换旧请求，旧响应由序号丢弃。
    if (loading.value && !form.value?.open && !busy.value && !exporting.value) {
      void firstPage();
      return;
    }
    void search();
  }
  function firstPage() {
    list.clear();
    list.locate(undefined);
    query.value.pageNum = 1;
    applied = { ...query.value };
    return refresh();
  }
  async function search() {
    if (!(await leave())) {
      query.value = { ...applied };
      return;
    }
    await firstPage();
  }
  async function reset() {
    if (!(await leave())) return;
    query.value = { pageNum: 1, pageSize: query.value.pageSize };
    await firstPage();
  }
  async function pageChange(page: number, pageSize: number) {
    if (!(await leave())) return;
    const pageNum = applied.pageSize === pageSize ? page : 1;
    Object.assign(query.value, { pageNum, pageSize });
    applied = { ...applied, pageNum, pageSize };
    await refresh();
  }
  function saved(id?: Id) {
    pending = list.refreshAfterSave(refresh, id);
  }
  async function create() {
    if (!can('add')) return;
    const denied = missing();
    if (denied.length) return message.warning('新建缺少权限：' + denied.join('、'));
    if (!(await leave())) return;
    list.locate(undefined);
    list.clear();
    await form.value?.showModal();
  }
  async function openQuote() {
    if (!canQuote.value || !(await leave())) return;
    if (list.single && rows.value.includes(list.single)) quoteRow.value = list.single;
  }
  async function openBatchPrices() {
    if (!canBatch.value || !(await leave())) return;
    const selected = list.targets;
    if (!selected.length || selected.length > 100) return message.warning('请勾选 1 至 100 个同款规格');
    if (selected.some((row) => !row.itemId || row.itemId !== selected[0].itemId || rowLock(row) || !rows.value.includes(row))) {
      return message.warning('请仅选择同款未审核的规格，并检查款色码及子款权限');
    }
    batchRows.value = [...selected];
  }
  async function reloadBatchRows() {
    const batch = batchRows.value;
    const session = captureSession();
    await list.refreshAfterSave(refresh);
    if (!isCurrentSession(session) || batch !== batchRows.value || failed.value || !canBatch.value) return [];
    return rows.value;
  }
  function selected(action: SkuAction) {
    return list.targets.filter((row) => eligible(row, action));
  }
  async function batch(action: SkuAction) {
    const targets = selected(action);
    if (!targets.length || !(await leave())) return;
    await runRecordBatch({
      rows: targets, label, action: actions[action], busy, refresh,
      execute: async (row) => {
        if (!can('query') || !row.itemId || !eligible(row, action) || !rows.value.includes(row)) throw new Error('记录或权限已变化');
        const { id, itemId, version } = row;
        if (action === 'approve' || action === 'revoke') return api[action]({ id, itemId, version });
        return productBarcodeApi.status({ id, itemId, version, disabledFlag: action === 'disable' });
      },
    });
  }
  async function download() {
    if (!can('export') || locked.value || failed.value) return;
    exporting.value = true;
    try {
      await api.exportExcel(applied);
    } catch (error) {
      if (!isStaleSessionError(error)) errorReporter.captureError(error);
    } finally {
      exporting.value = false;
    }
  }
  watch([() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, () => can('query'), signature], () => {
    sequence++;
    batchRows.value = [];
    quoteRow.value = undefined;
    rows.value = [];
    total.value = 0;
    loading.value = false;
    columns.value = [...base.value];
    query.value = { pageNum: 1, pageSize: PAGE_SIZE };
    void firstPage();
  }, { immediate: true });
  useUsageLink(module, () => loading.value, async (id) => {
    if (locked.value || form.value?.open || (activate && !(await activate()))) return false;
    if (locked.value || !form.value || form.value.open) return false;
    list.clear();
    list.locate(id);
    await form.value.showModal({ id, version: 0 });
  });
  defineExpose({ requestClose: leave });
  onBeforeUnmount(() => { sequence++; });

  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => tools.value, () => [...(tools.value?.arranged ?? columns.value), ...standardFields.value],
  );
  const { columns: standardFields } = useStandardSources<SkuRecord>({
    rows: () => rows.value, read: field => view(field) && referenceVisible(field), ids: (row) => row,
    refreshKey: () => rows.value,
    enabled: () => can('query') && view('itemId') && !loading.value && !failed.value,
  });
</script>
