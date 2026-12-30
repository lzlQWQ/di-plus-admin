<template>
  <a-alert v-if="!books.length" type="warning" show-icon message="请先申请成本盘点、仓库和对应数量月结的查询与字段权限" />
  <section v-else class="month-cost">
    <a-form class="query-form" :model="draft" @finish="search">
      <a-row class="query-form-row">
        <a-form-item label="账簿" class="query-form-item" required>
          <a-select v-model:value="draft.book" :options="books" :disabled="busy" style="width: 128px" @change="resetWarehouse" />
        </a-form-item>
        <a-form-item label="仓库" class="query-form-item" required>
          <CommonSelect :key="draft.book" v-model:value="draft.warehouseId" remote-search :disabled="busy" width="200px"
            :type="draft.book === 'material' ? 'stockMaterialMonthWarehouse' : 'stockMonthWarehouse'" @change="search" />
        </a-form-item>
        <a-form-item label="月份" class="query-form-item period" required>
          <a-date-picker v-model:value="draft.month" value-format="YYYY-MM" picker="month" :allow-clear="false"
            :disabled="busy" :disabled-date="future" @change="search" />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit" :loading="loading" :disabled="busy || !draft.warehouseId"><SearchOutlined />查询</a-button>
            <a-button :disabled="busy" @click="reset"><ReloadOutlined />重置</a-button>
          </a-space>
        </a-form-item>
      </a-row>
    </a-form>
    <a-card class="query-table-container" size="small" :bordered="false">
      <div v-if="result" class="summary">
        <strong>{{ result.warehouseName }} · {{ result.book }} · {{ result.month }}</strong>
        <a-tag :color="result.stockClosed ? 'green' : 'orange'">{{ result.stockClosed ? '数量已结' : '数量未结' }}</a-tag>
        <a-tag color="blue">{{ result.status }}</a-tag>
        <span v-if="view('totalAmount') && view('amount')">筛选期末金额 <strong>{{ result.totalAmount == null ? '有余量缺价' : displayDecimal(result.totalAmount) }}</strong></span>
        <span v-if="view('totalDifference') && view('difference')">调价差额 <strong>{{ displayDecimal(result.totalDifference) }}</strong></span>
        <a-popover v-if="view('history')" title="最近操作" trigger="click">
          <template #content>
            <div v-if="result.history?.length" class="history">
              <p v-for="entry in result.history" :key="entry.time + entry.operation">{{ entry.time }} · {{ entry.operation }}</p>
            </div>
            <span v-else>暂无操作</span>
          </template>
          <a-button>操作记录</a-button>
        </a-popover>
      </div>
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button :disabled="blocked || !list.single" @click="list.open(list.single)">详情</a-button>
          <a-button v-if="can('adjust') && editable" :disabled="!writable" @click="adjust(false)">月调价</a-button>
          <a-button v-if="can('adjust') && editable && view('inboundAmount')" :disabled="!canRecordCost" @click="adjust(true)">核定入库成本</a-button>
          <a-button v-for="action in actions" :key="action" :disabled="!operable" :loading="saving === action"
            :danger="['force','reopen','revoke','unlock'].includes(action)" @click="confirm(action)">{{ labels[action] }}</a-button>
          <a-button v-if="can('export')" v-privilege="'finance:monthCost:export'" :disabled="blocked || !result?.total"
            :loading="exporting" @click="exportExcel"><DownloadOutlined />导出</a-button>
          <ReportNote :notes="notes" :row="list.single" :save="saveNote" :disabled="busy || loading" :refresh-after-save="refreshNote"
            :readonly="!result?.canOperate || !editable" @saved="refresh" />
        </div>
        <div class="table-setting-block">
          <TableOperator :key="columnKey" :table-id="TABLE_ID_CONST.BUSINESS.FINANCE_MONTH_COST"
            @columns-state="referenceSettingsChanged"
            :model-value="settings" :refresh="refresh" @update:model-value="setColumns" />
        </div>
      </div>
      <a-alert v-if="failed" type="error" show-icon message="成本盘点读取失败，请刷新核对" />
      <a-empty v-else-if="!columns.length" description="请在列设置中恢复可见列" />
      <RecordTable v-else v-bind="list.table" :query="paging" :columns="displayColumns" :data-source="rows" row-key="id"
        :pin-leading="['itemCode', 'batch']"
        bordered size="small" :loading="loading || busy" :pagination="false" @query-change="firstPage">
        <template #bodyCell="{ column, text }">
          <template v-if="numeric(column.dataIndex)">{{ displayDecimal(text) }}</template>
          <template v-else>{{ text || '—' }}</template>
        </template>
        <template #emptyText><a-empty v-if="!loading" :description="applied ? '当前条件下暂无批次' : '选择仓库后查看批次成本'" /></template>
      </RecordTable>
      <div v-if="!failed" class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination :current="paging.pageNum" :page-size="paging.pageSize" :total="result?.total || 0" :disabled="blocked"
          :page-size-options="PAGE_SIZE_OPTIONS" :show-total="showTableTotal" show-size-changer show-less-items show-quick-jumper @change="page" />
      </div>
      <RecordPreview title="批次成本" :list="list" :columns="previewColumns">
        <template #value="{ value, column }">{{ numeric(column.dataIndex || '') ? displayDecimal(value) : value || '—' }}</template>
      </RecordPreview>
    </a-card>
    <PriceForm ref="form" :writable="writable" :can-record-cost="canRecordCost" :active-id="list.single?.id"
      :refresh-after-save="refreshPrice" />
  </section>
</template>

<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue';
  import dayjs, { type Dayjs } from 'dayjs';
  import { Modal, message } from 'ant-design-vue';
  import { SearchOutlined, ReloadOutlined, DownloadOutlined } from '@ant-design/icons-vue';
  import { monthCostApi as api } from '/@/api/business/finance/month-cost/month-cost-api';
  import type { Action, Book, Change, CostPage, CostRow, Period } from '/@/api/business/finance/month-cost/month-cost-model';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { usePartyTable } from '/@/components/business/partner/party-fields';
  import { useCostReferences } from './references';
  import ReportNote from '/@/components/business/report-note/index.vue';
  import { useReportNote, type NoteValue } from '/@/components/business/report-note/notes';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { compareNumber, displayDecimal } from '/@/lib/decimal';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import PriceForm from './form.vue';

  defineOptions({ name: 'FinanceMonthCost' });
  const user = useUserStore();
  const can = (action: string) => user.permissionsReady && user.hasPermission('finance:monthCost:' + action);
  const see = (resource: string, ...keys: string[]) => keys.every((key) => user.canViewField(resource, key));
  function view(key: string): boolean {
    if (key === 'amount' && !see('financeMonthCost', 'price', 'closing')) return false;
    if (key === 'openingAmount' && !see('financeMonthCost', 'price', 'opening')) return false;
    if (key === 'difference' && !see('financeMonthCost', 'price', 'opening', 'closing', 'openingAmount', 'amount')) return false;
    if (key === 'inboundAmount' && !see('financeMonthCost', 'price', 'inbound')) return false;
    if (key === 'weightedPrice' && !see('financeMonthCost', 'price', 'inbound', 'inboundAmount', 'opening', 'openingAmount')) return false;
    if (key === 'weightedOutboundAmount' && (!view('weightedPrice') || !see('financeMonthCost', 'outbound'))) return false;
    return see('financeMonthCost', key);
  }
  const books = computed(() => {
    const items: { value: Book; label: string }[] = [];
    if (!can('query') || !user.hasPermission('basic:warehouse:query') || !see('basicWarehouse', 'code', 'name')
        || !see('financeMonthCost', 'book', 'warehouseName', 'month', 'stockClosed', 'status', 'itemCode', 'batch')) return items;
    const required = ['month', 'warehouseName', 'itemCode', 'batch', 'opening', 'inbound', 'outbound', 'closing', 'closed'];
    if (user.hasPermission('stock:month:query') && user.hasPermission('stock:finished:query') &&
        user.hasPermission('product:item:query') && see('productItem', 'code', 'name') &&
        see('stockFinished', 'warehouseName', 'itemCode', 'itemName', 'batch', 'eventTime', 'balance') &&
        see('stockMonth', ...required)) items.push({ value: 'finished', label: '成品' });
    if (user.hasPermission('stock:materialMonth:query') && user.hasPermission('supply:inbound:inventory') &&
        see('supplyInbound', 'warehouseId', 'materialId', 'batch', 'balance', 'quantity') && see('stockMaterialMonth', ...required) &&
        ((user.hasPermission('material:item:query') && see('materialItem', 'code', 'name')) ||
          (user.hasPermission('material:accessory:query') && see('materialAccessory', 'code', 'name')))) {
      items.push({ value: 'material', label: '物料' });
    }
    return items;
  });
  const future = (date: Dayjs) => date.isAfter(dayjs(), 'month');
  const draft = reactive<Partial<Period>>({});
  const applied = ref<Period>();
  const paging = reactive<HeaderQuery & { pageNum: number; pageSize: number }>({ pageNum: 1, pageSize: PAGE_SIZE });
  const result = ref<CostPage>();
  const form = ref<InstanceType<typeof PriceForm>>();
  const loading = ref(false);
  const saving = ref<Action>();
  const exporting = ref(false);
  const failed = ref(false);
  const busy = computed(() => !!saving.value || exporting.value);
  const blocked = computed(() => !result.value || busy.value || loading.value);
  const coreTitles = {
    itemCode: '货品编码', batch: '批号', opening: '期初数量', inbound: '入库数量', outbound: '出库数量',
    closing: '期末数量', openingAmount: '期初金额', price: '月成本单价', amount: '期末金额', difference: '调价差额',
  };
  const titles: Record<string, string> = {
    ...coreTitles, inboundAmount: '入库成本金额', weightedPrice: '月加权单价', weightedOutboundAmount: '加权出库金额',
  };
  const numeric = (key: string) => !!titles[key] && !['itemCode', 'batch'].includes(key);
  const notes = useReportNote('financeMonthCost', () => !!books.value.length);
  const baseColumns = computed(() => [...Object.keys(titles).filter(view).map((dataIndex) => ({
    dataIndex, title: titles[dataIndex], width: numeric(dataIndex) ? 134 : 168, align: numeric(dataIndex) ? 'right' : 'left',
    ellipsis: true, headerQuery: true,
  })), ...notes.columns.value]);
  const columns = ref<TableColumn[]>([]);
  const columnKey = computed(() => JSON.stringify(baseColumns.value));
  function setColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (column) => baseColumns.value.some((base) => column.dataIndex === base.dataIndex));
  }
  const rows = computed(() => (result.value?.list || []).map((row) => ({ ...row, ...notes.values(row) })));
  const list = useRecordList<CostRow>(() => rows.value, { disabled: () => blocked.value });
  const currentBook = () => applied.value?.book;
  const showItem = () => !!result.value && !failed.value && !loading.value && view('itemCode')
    && books.value.some(({ value }) => value === currentBook());
  const {
    settings, columns: displayColumns, visible: referenceVisible, changed: referenceSettingsChanged,
  } = usePartyTable(
    () => columns.value, () => columns.value, () => ({ itemCode: itemFields.value })
  );
  const itemFields = useCostReferences(() => rows.value, currentBook,
    () => showItem() && referenceVisible('itemCode'), 'list');
  const details = useCostReferences(() => list.current ? [list.current] : [], currentBook,
    () => showItem() && list.previewOpen, 'detail');
  const previewColumns = computed(() => [...baseColumns.value, ...details.value]);
  const editable = computed(() => ['未盘点', '草稿'].includes(result.value?.status || ''));
  const operable = computed(() => !blocked.value && !!result.value?.stockClosed && !!result.value.canOperate && Object.keys(coreTitles).every(view));
  const writable = computed(() => can('adjust') && editable.value && operable.value && !!list.single &&
    user.canEditField(list.single.price == null ? 'financeMonthCostCreate' : 'financeMonthCost', 'price'));
  const canRecordCost = computed(() => can('adjust') && editable.value && operable.value && view('inboundAmount') && !!list.single &&
    compareNumber(list.single.inbound, 0) === 1 &&
    user.canEditField(list.single.inboundAmount == null ? 'financeMonthCostCreate' : 'financeMonthCost', 'inboundAmount'));
  const labels: Record<Action, string> = {
    approve: '盘点审核', revoke: '撤销审核', close: '金额月结', reopen: '反月结', lock: '锁期', unlock: '解锁', force: '强制反月结',
  };
  const next: Record<CostPage['status'], Action[]> = {
    未盘点: ['approve'], 草稿: ['approve'], 已审核: ['close', 'revoke'], 已月结: ['lock', 'reopen'], 已锁期: ['unlock', 'force'],
  };
  const actions = computed(() => result.value ? next[result.value.status].filter(can) : []);
  let revision = 0;

  function resetWarehouse() {
    draft.warehouseId = undefined;
    delete paging.headerFilters;
    delete paging.headerSort;
    notes.reset();
    search();
  }
  function reset() {
    draft.book = books.value[0]?.value;
    draft.month = dayjs().subtract(1, 'month').format('YYYY-MM');
    resetWarehouse();
  }
  function search() {
    if (busy.value) return;
    const { book, warehouseId, month } = draft;
    applied.value = book && warehouseId && month ? { book, warehouseId, month } : undefined;
    firstPage();
  }
  function firstPage() {
    paging.pageNum = 1;
    void refresh();
  }
  function page(num: number, size: number) {
    if (blocked.value) return;
    paging.pageNum = paging.pageSize === size ? num : 1;
    paging.pageSize = size;
    void refresh();
  }
  function refresh() {
    return load();
  }
  async function load(locate?: CostRow['id']) {
    if (busy.value) return;
    const current = ++revision;
    const session = captureSession();
    if (!locate) {
      list.clear();
      list.closePreview();
      list.locate(undefined);
      result.value = undefined;
    }
    loading.value = false;
    failed.value = false;
    const period = applied.value;
    if (!period || !books.value.some((item) => item.value === period.book)) return;
    loading.value = true;
    try {
      const { data } = await api.page(notes.params({ ...period, ...paging }));
      if (current !== revision || !isCurrentSession(session)) return;
      if (data.month !== period.month || !data.warehouseName || !next[data.status]) throw new Error('财务期间信息不完整');
      const last = Math.max(1, Math.ceil(data.total / paging.pageSize));
      if (paging.pageNum > last) {
        paging.pageNum = last;
        await load(locate);
        return;
      }
      result.value = data;
    } catch (error) {
      if (current !== revision || !isCurrentSession(session)) return;
      result.value = undefined;
      failed.value = true;
      errorReporter.captureError(error);
    } finally {
      if (current === revision) loading.value = false;
    }
  }
  function change(): Change {
    if (!applied.value || !result.value) throw new Error('请先查询盘点月份');
    return { ...applied.value, version: result.value.version, stockVersion: result.value.stockVersion };
  }
  function selectedLot() {
    return list.single ? { ...list.single, weightedPrice: view('weightedPrice') ? list.single.weightedPrice : undefined } : undefined;
  }
  async function refreshLot(id: CostRow['id'], period: Period) {
    const samePeriod = () => applied.value?.book === period.book && applied.value.month === period.month &&
      applied.value.warehouseId === period.warehouseId;
    if (busy.value || loading.value || !samePeriod() || list.single?.id !== id) throw new Error('批次或盘点期间已变化');
    await list.refreshAfterSave(() => load(id), id);
    await nextTick();
    if (failed.value || loading.value || !samePeriod() || list.single?.id !== id || !result.value) {
      throw new Error('该批次已不在当前查询结果中');
    }
  }
  async function refreshPrice(before: Change, id: CostRow['id']) {
    await refreshLot(id, before);
    const row = selectedLot();
    if (!row || !result.value) throw new Error('无法读取已保存的批次');
    return { row, change: change(), warehouse: result.value.warehouseName };
  }
  async function refreshNote() {
    if (!list.single) throw new Error('请重新选择批次');
    await refreshLot(list.single.id, change());
  }
  function adjust(inbound: boolean) {
    if (!(inbound ? canRecordCost.value : writable.value) || !list.single || !result.value) return;
    const row = selectedLot();
    if (row) form.value?.showModal(change(), row, result.value.warehouseName, inbound);
  }
  async function saveNote(body: NoteValue) {
    if (blocked.value || !editable.value || !result.value?.canOperate || !list.single?.note) throw new Error('请选择可维护的批次');
    await api.saveNote({ ...change(), lotId: list.single.id, noteVersion: body.version, extensions: body.extensions });
  }
  function confirm(action: Action) {
    if (!operable.value || !actions.value.includes(action) || !result.value) return;
    const data = change();
    const session = captureSession();
    const current = revision;
    Modal.confirm({
      title: labels[action] + ' · ' + result.value.warehouseName + ' · ' + result.value.book + ' · ' + result.value.month,
      content: action === 'force' ? '将解除本期金额锁并恢复为草稿，保留历史快照。整个仓库均受影响。' : '按整仓所有批次操作，包含筛选外的批次。',
      okText: labels[action],
      cancelText: '取消',
      onOk: async () => {
        if (current !== revision || !isCurrentSession(session) || !operable.value || !actions.value.includes(action)) return;
        saving.value = action;
        try {
          await api[action](data);
          if (current === revision && isCurrentSession(session)) message.success(labels[action] + '成功');
        } catch (error) {
          if (current === revision && isCurrentSession(session)) errorReporter.captureError(error);
        } finally {
          if (current === revision) {
            saving.value = undefined;
            if (isCurrentSession(session)) void refresh();
          }
        }
      },
    });
  }
  async function exportExcel() {
    if (!can('export') || blocked.value || !applied.value || !result.value?.total) return;
    const current = revision;
    exporting.value = true;
    try {
      await api.exportExcel(notes.params({ ...applied.value, ...paging, pageNum: 1 }));
    } catch (error) {
      if (current === revision) errorReporter.captureError(error);
    } finally {
      if (current === revision) exporting.value = false;
    }
  }
  watch(columnKey, () => setColumns(baseColumns.value), { immediate: true });
  watch([() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, books], () => {
    form.value?.cancel();
    saving.value = undefined;
    exporting.value = false;
    reset();
  }, { immediate: true });
  onBeforeUnmount(() => { revision++; });
</script>

<style scoped>
  .month-cost { min-width: 0; }
  .summary {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-bottom: 12px;
    overflow-wrap: anywhere;
  }
  .summary :deep(.ant-tag) { margin-inline-end: 0; }
  @container query (min-width: 284px) and (max-width: 560px) {
    /* 停靠详情时月份与查询同排，为表格和分页留出空间。 */
    .query-form-row .period { flex: 1 1 176px; }
    .period :deep(.ant-picker) { padding-inline: 6px; }
    .query-form-row .period + .query-form-item { flex: 0 0 auto; }
    .period + .query-form-item :deep(.ant-btn) { padding-inline: 8px; }
    .period + .query-form-item :deep(.anticon) { display: none; }
    .period + .query-form-item :deep(.anticon + span) { margin-inline-start: 0; }
  }
  .history { max-height: min(420px, 60vh); overflow: auto; }
  .history p { margin: 4px 0; }
</style>
