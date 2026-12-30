<template>
  <div v-if="can('query')" class="product-catalog sku-catalog">
    <a-form class="query-form" :model="query" :disabled="locked" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="view('itemCode')" class="query-form-item" label="款号">
          <a-input v-model:value.trim="query.keyword" placeholder="输入款号" allow-clear :maxlength="160" style="width: 148px" />
        </a-form-item>
        <a-form-item v-if="view(target)" class="query-form-item" :label="labels[target]">
          <CommonSelect v-if="kind === 'customer'" v-model:value="query.customerId" type="customer" width="220px"
            :params="customerParams" :disabled="locked" placeholder="全部客户" />
          <DictSelect v-else v-model:value="query.priceType" :dict-code="CUSTOMER_DICT_CODES.PRICE_TYPE" :disabled="locked" placeholder="全部类型" />
        </a-form-item>
        <a-form-item v-if="view('approvedFlag')" label="审核状态" class="query-form-item">
          <BooleanSelect v-model:value="query.approvedFlag" true-label="已审核" false-label="未审核" placeholder="全部" :disabled="locked" />
        </a-form-item>
        <a-form-item v-if="periods.every(view)" label="有效日期" class="query-form-item">
          <a-date-picker v-model:value="query.effectiveDate" value-format="YYYY-MM-DD" placeholder="当日有效" />
        </a-form-item>
        <QuickFilter v-if="sourceVisible" module="productPrice" :value="query.extensionFilter" @apply="applyFilter" />
        <template v-if="expanded">
          <a-form-item v-for="key in moreFields" :key="key" class="query-form-item" :label="labels[key]">
            <a-input v-model:value.trim="query[key]" :placeholder="key === 'barcode' ? '扫描或输入完整条码' : '精确匹配'" :maxlength="160" allow-clear
              :style="{ width: key === 'barcode' ? '186px' : '118px' }" />
          </a-form-item>
        </template>
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit"><template #icon><SearchOutlined /></template>查询</a-button>
            <a-button @click="reset"><template #icon><ReloadOutlined /></template>重置</a-button>
            <a-button v-if="moreFields.length" type="link" :aria-expanded="expanded" @click="expanded = !expanded">
              {{ expanded ? '收起' : moreCount ? '规格筛选（' + moreCount + '）' : '规格筛选' }}
            </a-button>
          </a-space>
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
          <a-button v-for="action in visibleActions" :key="action" :disabled="locked || !selected(action).length" @click="batch(action)">
            {{ actions[action] }}
          </a-button>
          <a-button v-if="can('export')" v-privilege="prefix + 'export'" :disabled="locked || failed" :loading="exporting" @click="download">导出</a-button>
          <CompanyTools v-if="sourceVisible" ref="tools" module="productPrice" :columns="columns" :rows="rows" inline-values />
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
      <a-alert v-if="failed" type="error" message="价格加载失败，请刷新重试" show-icon />
      <RecordTable v-else v-bind="list.table" :columns="personalListColumns" :data-source="rows" :loading="loading" :query="query"
        :pagination="false" row-key="id" size="small" bordered :scroll="{ x: 'max-content' }" @query-change="search">
        <template #bodyCell="{ column, text }">
          <template v-if="column.dataIndex === 'approvedFlag'">
            <a-tag v-if="typeof text === 'boolean'" :color="text ? 'success' : 'warning'">{{ text ? '已审核' : '未审核' }}</a-tag><span v-else>—</span>
          </template>
          <DictLabel v-else-if="column.dataIndex === 'priceType'" :data-value="text" :dict-code="CUSTOMER_DICT_CODES.PRICE_TYPE" />
          <template v-else-if="column.dataIndex === 'price'">{{ displayDecimal(text) }}</template>
          <template v-else-if="periods.includes(column.dataIndex)">{{ text || '不限' }}</template>
        </template>
      </RecordTable>
      <div v-if="!failed" class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination :current="query.pageNum" :page-size="query.pageSize" :total="total" :page-size-options="PAGE_SIZE_OPTIONS" :show-total="showTableTotal"
          show-size-changer show-quick-jumper show-less-items @change="pageChange" />
      </div>
    </a-card>
    <CustomerBatchPrices v-if="batchRows.length" :kind="kind" :rows="batchRows" :reload-rows="reloadBatchRows" @close="batchRows = []" @reload-list="refresh" />
    <CustomerPriceForm ref="form" :kind="kind" :navigation="list.navigation" @reload-list="saved" />
  </div>
  <a-result v-else status="403" title="请检查客户价、价格管理、客户与款号档案的查询权限" />
</template>

<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { useStandardSources } from '/@/components/business/product/sku/standard-sources';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import { computed, defineAsyncComponent, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
  import { PlusOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons-vue';
  import { message } from 'ant-design-vue';
  import { customerPriceApi as api, type CustomerPrice, type CustomerPriceQuery, type PriceAction, type PriceKind } from '/@/api/business/product/price/customer-price-api';
  import { periods } from '/@/api/business/product/sku-model';
  import { actions, dropHiddenPriceHeaders, customerPriceAccess, labels, skuFields } from '/@/components/business/product/sku/customer-price-access';
  import CustomerBatchPrices from '/@/components/business/product/sku/components/customer-batch-prices.vue';
  import CustomerPriceForm from '/@/components/business/product/sku/components/customer-price-form.vue';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import { runRecordBatch, useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import DictLabel from '/@/components/support/dict-label/index.vue';
  import DictSelect from '/@/components/support/dict-select/index.vue';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import { CUSTOMER_DICT_CODES } from '/@/constants/business/customer/customer-const';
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
  const { kind } = defineProps<{ kind: PriceKind }>();
  const user = useUserStore();
  const customerParams = { includeDisabled: true };
  const { can, view, label, prefix, missing, eligible, allowed, target, write, locked: rowLock } = customerPriceAccess(kind, user);
  const sourceVisible = computed(() => view('skuId') && view('itemCode'));
  const tableId = kind === 'customer' ? TABLE_ID_CONST.BUSINESS.SKU_CUSTOMER_PRICE : TABLE_ID_CONST.BUSINESS.SKU_LEVEL_PRICE;
  const visibleActions = computed(() => (Object.keys(actions) as PriceAction[]).filter(allowed));
  const base = computed(() => {
    const keys = [kind === 'customer' ? 'customerName' : 'priceType', 'po', ...skuFields, 'price', 'approvedFlag', ...periods, 'remark', 'approveTime', 'createTime', 'updateTime'] as const;
    return keys.filter(view).map((key) => ({
      title: labels[key], dataIndex: key, headerQuery: true, ellipsis: true, align: key === 'price' ? 'right' : 'left',
      width: key.endsWith('Time') || ['itemName', 'barcode', 'customerName', 'remark', 'price'].includes(key) ? 188 : 138,
    }));
  });
  const signature = computed(() => base.value.map((col) => col.dataIndex).join(','));
  const columns = ref<TableColumn[]>([]);
  function changeColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (col) => base.value.some((item) => item.dataIndex === col.dataIndex));
    if (dropHiddenPriceHeaders(query.value, columns.value)) void search();
  }

  const rows = shallowRef<CustomerPrice[]>([]);
  const total = ref(0);
  const loading = ref(false);
  const failed = ref(false);
  const busy = ref(false);
  const exporting = ref(false);
  const asking = ref(false);
  const batchRows = shallowRef<CustomerPrice[]>([]);
  const canBatch = computed(() => can('batchUpdate') && write('price', false) && periods.every(view));
  const form = shallowRef<InstanceType<typeof CustomerPriceForm>>();
  const locked = computed(() => batchRows.value.length > 0 || !can('query') || loading.value || asking.value || busy.value || exporting.value || !!form.value?.saving);
  const query = ref<CustomerPriceQuery>({ kind, pageNum: 1, pageSize: PAGE_SIZE });
  const expanded = ref(false);
  const moreFields = computed(() => (['colorName', 'sizeName', 'barcode'] as const).filter(view));
  const moreCount = computed(() => moreFields.value.filter((key) => query.value[key]).length);
  let applied: CustomerPriceQuery = { ...query.value };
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
    if (!sourceVisible.value) return;
    query.value.extensionFilter = value;
    // 已发布的默认筛选可晚于初次加载到达，丢弃旧响应。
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
    query.value = { kind, pageNum: 1, pageSize: query.value.pageSize };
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
  async function openBatchPrices() {
    if (!canBatch.value || !(await leave())) return;
    const selected = list.targets;
    if (!selected.length || selected.length > 100) return message.warning('请勾选 1 至 100 条定价');
    if (selected.some((row) => rowLock(row) || !rows.value.includes(row))) {
      return message.warning('请仅选择未审核的价格，并检查款色码权限');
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
  function selected(action: PriceAction) {
    return list.targets.filter((row) => eligible(row, action));
  }
  async function batch(action: PriceAction) {
    const targets = selected(action);
    if (!targets.length || !(await leave())) return;
    await runRecordBatch({
      rows: targets, label, action: actions[action], busy, refresh,
      execute: async (row) => {
        if (!eligible(row, action) || !rows.value.includes(row)) throw new Error('记录或权限已变化');
        return api[action]({ id: row.id, version: row.version });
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
    rows.value = [];
    total.value = 0;
    loading.value = false;
    columns.value = [...base.value];
    query.value = { kind, pageNum: 1, pageSize: PAGE_SIZE };
    void firstPage();
  }, { immediate: true });
  defineExpose({ requestClose: leave });
  onBeforeUnmount(() => { sequence++; });

  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => tools.value, () => [...(tools.value?.arranged ?? columns.value), ...customerFields.value, ...standardFields.value], () => sourceVisible.value,
  );
  const { columns: customerFields } = useReferenceFields<CustomerPrice>({
    source: 'customer', label: '客户', slot: 'customer',
    rows: () => rows.value, refreshKey: () => rows.value, id: (row) => row.customerId,
    enabled: () => kind === 'customer' && can('query') && view('customerId') && referenceVisible('customerName') && !loading.value && !failed.value,
  });

  const { columns: standardFields } = useStandardSources<CustomerPrice>({
    rows: () => rows.value, read: field => view(field) && referenceVisible(field), ids: (row) => row,
    refreshKey: () => rows.value, enabled: () => can('query') && sourceVisible.value && !loading.value && !failed.value,
  });
</script>
