<template>
  <a-alert v-if="blockedReason" type="warning" show-icon :message="blockedReason" />
  <section v-else-if="allowed" :key="revision" class="month-report">
    <a-form class="query-form" :model="draft" @finish="search">
      <a-row class="query-form-row">
        <a-form-item class="query-form-item" label="仓库" required>
          <CommonSelect v-model:value="draft.warehouseId" :type="warehouseType" width="196px" placeholder="请选择仓库" remote-search :disabled="busy" @change="search" />
        </a-form-item>
        <a-form-item class="query-form-item" label="月份" required>
          <a-date-picker v-model:value="draft.month" picker="month" value-format="YYYY-MM" :disabled-date="future" :allow-clear="false" :disabled="busy" @change="search" />
        </a-form-item>
        <a-form-item v-if="material && view('category')" class="query-form-item" label="类别">
          <a-select v-model:value="draft.category" :options="categoryOptions" allow-clear placeholder="全部类别" :disabled="busy" style="width: 120px" @change="categoryChanged" />
        </a-form-item>
        <a-form-item v-if="keywords.label" class="query-form-item">
          <a-input v-model:value.trim="draft.keyword" :placeholder="keywords.placeholder" :aria-label="keywords.label" :title="keywords.label"
            :maxlength="255" allow-clear :disabled="busy" class="month-keyword" />
        </a-form-item>
        <a-form-item v-if="view('closing')" class="query-form-item">
          <a-checkbox v-model:checked="draft.hideZero" :disabled="busy" @change="quantityChanged('hideZero')">隐藏期末为零</a-checkbox>
        </a-form-item>
        <a-form-item v-if="canCheckAbnormal" class="query-form-item">
          <a-checkbox v-model:checked="draft.abnormalOnly" :disabled="busy" @change="quantityChanged('abnormalOnly')">仅看期初或期末为负</a-checkbox>
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit" :loading="loading" :disabled="busy || !draft.warehouseId"><SearchOutlined />查询</a-button>
            <a-button :disabled="busy" @click="reset"><ReloadOutlined />重置</a-button>
            <a-button v-if="variants.length" type="link" :aria-expanded="expanded" @click="expanded = !expanded">
              {{ expanded ? '收起筛选' : '更多筛选' }}{{ activeCount ? '（' + activeCount + '）' : '' }}
              <UpOutlined v-if="expanded" /><DownOutlined v-else />
            </a-button>
          </a-space>
        </a-form-item>
      </a-row>
      <a-row v-if="expanded && variants.length" class="query-form-row">
        <a-form-item v-for="key in variants" :key="key" :label="titles[key]" class="query-form-item">
          <a-input v-model:value.trim="draft[key]" :aria-label="titles[key]" :disabled="busy" :maxlength="255" allow-clear />
        </a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div v-if="result" class="period" aria-live="polite">
        <strong>{{ result.warehouseName }}</strong>
        <strong>{{ result.month }}</strong>
        <a-tag v-if="closed !== undefined" :color="closed ? 'success' : 'processing'">{{ closed ? '已月结' : '试算' }}</a-tag>
        <a-tag v-if="periodLocked" color="warning">已锁月</a-tag>
        <span v-if="view('closedBy') && result.closedBy">月结人 {{ result.closedBy }}</span>
        <span v-if="view('closedTime') && result.closedTime">月结时间 {{ result.closedTime }}</span>
        <span v-if="nextMonth">下一结账月 {{ nextMonth }}</span>
        <span v-if="hint">{{ hint }}</span>
      </div>
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button :disabled="locked || !list.single" @click="list.open(list.single)">详情</a-button>
          <ReportNote v-if="notes.active.value" :notes="notes" :row="list.single" :save="saveNote"
            :disabled="busy || loading" :readonly="closed !== false" :refresh-after-save="refreshNote" @saved="refresh" />
          <a-button v-if="can('export')" v-privilege="permission + ':export'" :loading="exporting" :disabled="locked || !total" title="按已查询的条件导出所有页" @click="exportExcel">
            <DownloadOutlined />导出
          </a-button>
          <a-button v-if="can('close') && view('closed')" type="primary" :disabled="locked || !canClose" :loading="saving === 'close'" @click="confirm('close')">
            {{ catchUp ? '补结至所选月' : '月结' }}
          </a-button>
          <a-button v-if="can('reopen') && view('closed')" danger :disabled="locked || !canReopen" :loading="saving === 'reopen'" @click="confirm('reopen')">
            反月结
          </a-button>
          <template v-if="closed && view('locked')">
            <a-button v-if="can('lock') && !periodLocked" :disabled="locked || !canRevise('lock')" @click="confirm('lock')">锁月</a-button>
            <a-button v-if="can('unlock') && periodLocked" danger :disabled="locked || !canRevise('unlock')" @click="confirm('unlock')">解锁月份</a-button>
            <a-button v-if="can('recalculate')" :disabled="locked || !canRevise('recalculate')" @click="confirm('recalculate')">重算月结</a-button>
          </template>
          <template v-if="can('batchClose') && can('close') && view('closed') && canClose">
            <CommonSelect v-model:value="additional" :type="warehouseType" multiple width="224px" placeholder="另选批量月结仓库" remote-search :disabled="locked" />
            <a-button :disabled="locked || !additional.length" :loading="batchBusy" @click="confirmBatch">批量月结</a-button>
          </template>
          <a-popover v-if="result && view('history')" trigger="click" :title="result.warehouseName + ' · ' + result.month" placement="bottom">
            <template #content>
              <div v-if="history.length" class="month-history">
                <div v-for="(entry, index) in history" :key="index">
                  <time>{{ entry.time }}</time>
                  <strong>{{ entry.operation }}</strong>
                </div>
              </div>
              <span v-else>该月暂无月结记录</span>
            </template>
            <a-button>月结记录</a-button>
          </a-popover>
          <span class="note">按{{ stockLabel }}批次和过账时间统计，冲销按变动方向计入</span>
          <span v-if="material && result && (canClose || canReopen)" class="note">月结与反月结覆盖整仓面辅料</span>
        </div>
        <div class="table-setting-block">
          <TableOperator
            :key="columnKey"
            :table-id="tableId"
            :model-value="columns"
            :refresh="refresh"
            @update:model-value="setColumns"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>
      <a-alert v-if="failed" type="error" show-icon message="月结报表读取失败，请刷新重试" />
      <a-empty v-else-if="!visibleColumns.length" description="所有可见列已隐藏，请在列设置中恢复" />
      <RecordTable v-else v-bind="list.table" :query="paging" :columns="personalListColumns" :data-source="rows" row-key="id"
        :loading="loading || busy" :pagination="false" bordered size="small" @query-change="firstPage">
        <template #bodyCell="{ column, text }">
          <span v-if="quantities.has(column.dataIndex)" class="quantity" :class="{ closing: column.dataIndex === 'closing', negative: negative(text) }">{{ displayDecimal(text) }}</span>
          <template v-else>{{ text || '—' }}</template>
        </template>
        <template #emptyText>
          <a-empty v-if="!loading" :description="applied ? '当前条件下暂无' + stockLabel + '批次' : '选择仓库后查看月结报表'" />
        </template>
      </RecordTable>
      <div v-if="!failed" class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination :current="paging.pageNum" :page-size="paging.pageSize" :total="total" :disabled="locked"
          :page-size-options="PAGE_SIZE_OPTIONS" :show-total="showTableTotal" show-size-changer show-less-items show-quick-jumper @change="page" />
      </div>
      <RecordPreview :title="stockLabel + '批次 · ' + (result?.month || '')" :list="list" :columns="previewColumns">
        <template #value="{ value, column }">
          <span v-if="quantities.has(column.dataIndex || '')" class="quantity" :class="{ negative: negative(value) }">{{ displayDecimal(value) }}</span>
          <template v-else>{{ value || '—' }}</template>
        </template>
      </RecordPreview>
    </a-card>
  </section>
</template>

<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
  import dayjs, { type Dayjs } from 'dayjs';
  import { Modal, message } from 'ant-design-vue';
  import { SearchOutlined, ReloadOutlined, DownloadOutlined, DownOutlined, UpOutlined } from '@ant-design/icons-vue';
  import { stockMonthApi, type MonthFilters, type MonthPage, type MonthRow, type Period } from '/@/api/business/stock/month-api';
  import { stockMaterialMonthApi, type MaterialMonthFilters, type MaterialMonthRow } from '/@/api/business/stock/material-month-api';
  import type { ArchiveColumn, StockLinks } from '/@/api/business/stock/stock-report-api';
  import { archiveColumns, archiveSource, archiveValues } from './archive-columns';
  import ReportNote from '/@/components/business/report-note/index.vue';
  import { useReportNote, type NoteRow, type NoteValue } from '/@/components/business/report-note/notes';
  import { isSkuField, skuFields, keywordPrompt, titles as reportTitles } from '/@/components/business/stock/report-fields';
  import { useStockVariantAccess, useStockLocations } from '/@/components/business/stock/report-permissions';
  import { useRecordList } from '/@/components/framework/record-list';
  import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import { permittedColumns } from '../design/company-order';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { displayDecimal } from '/@/lib/decimal';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';

  defineOptions({ name: 'StockMonthReport' });
  const props = defineProps<{ kind: 'material' | 'finished' }>();
  // 两个菜单各有独立组件实例和列设置。按入口固定请求路径，切换查询条件不能切换账套。
  const material = props.kind === 'material';
  const api = material ? stockMaterialMonthApi : stockMonthApi;
  const permission = material ? 'stock:materialMonth' : 'stock:month';
  const resource = material ? 'stockMaterialMonth' : 'stockMonth';
  const stockLabel = material ? '物料' : '成品';
  const warehouseType = material ? 'stockMaterialMonthWarehouse' : 'stockMonthWarehouse';
  const tableId = material ? TABLE_ID_CONST.BUSINESS.STOCK_MATERIAL_MONTH : TABLE_ID_CONST.BUSINESS.STOCK_MONTH;

  type Row = MonthRow & MaterialMonthRow;
  type Filters = MonthFilters & MaterialMonthFilters;
  type Field = Exclude<keyof Row, 'id' | 'skuId' | keyof StockLinks>;
  type Revision = 'lock' | 'unlock' | 'recalculate';
  type Operation = 'close' | 'reopen' | Revision;
  const titles = { ...reportTitles, itemCode: material ? '物料编码' : '款号', itemName: material ? '物料名称' : '款名',
    batch: material ? '批号' : reportTitles.batch, binName: '库位' };
  const user = useUserStore();
  const seeVariant = useStockVariantAccess();
  const see = (resource: string, ...fields: string[]) => fields.every((key) => user.canViewField(resource, key));
  const permitted = computed(() => user.permissionsReady && user.hasPermission(permission + ':query'));
  const sources = [
    { value: '面料', resource: 'materialItem', permission: 'material:item:query' },
    { value: '辅料', resource: 'materialAccessory', permission: 'material:accessory:query' },
  ] as const;
  const categories = computed(() => material ? sources.filter((source) =>
    user.hasPermission(source.permission) && see(source.resource, 'code', 'name')) : []);
  const categoryOptions = computed(() => categories.value.map(({ value }) => ({ label: value, value })));
  const blockedReason = computed(() => {
    if (!permitted.value) return '';
    if (!see(resource, 'warehouseName', 'month')) return '请先申请月结报表的仓库、月份查看权限';
    if (!user.hasPermission('basic:warehouse:query') || !see('basicWarehouse', 'code', 'name')) return '请先申请仓库档案查询及编码、名称查看权限';
    if (material) {
      if (!user.hasPermission('supply:inbound:inventory') || !see('supplyInbound', 'warehouseId', 'materialId', 'batch', 'balance', 'quantity'))
        return '请核对物料库存台账查询及仓库、物料、批号、实存和数量查看权限';
      return categories.value.length ? '' : '请先申请面料或辅料档案查询及编码、名称查看权限';
    }
    if (!user.hasPermission('product:item:query') || !see('productItem', 'code', 'name')) return '请先申请款号档案查询及编码、名称查看权限';
    if (!user.hasPermission('stock:finished:query') || !see('stockFinished', 'warehouseName', 'itemCode', 'itemName', 'batch', 'eventTime', 'balance'))
      return '请核对成品库存台账查询及仓库、商品编码、名称、批号、过账时间、实存查看权限';
    return '';
  });
  const allowed = computed(() => permitted.value && !blockedReason.value);
  const can = (action: Operation | 'export' | 'batchClose') => allowed.value && user.hasPermission(permission + ':' + action);
  const quantities = new Set(['opening', 'inbound', 'outbound', 'closing']);
  const negative = (value: unknown) => displayDecimal(value).startsWith('-');
  const canCheckAbnormal = computed(() => view('opening') && view('closing'));
  function materialSource(key: string, category?: MaterialMonthRow['category']) {
    if (archiveSource(key)) return !!archiveSource(key, category);
    if (key === 'binName') return see('supplyInbound', 'binId');
    if (key !== 'color' && key !== 'spec' && key !== 'unit') return true;
    const field = { color: 'colors', spec: 'specifications', unit: 'purchaseUnitId' }[key];
    return see('supplyInbound', key) && categories.value.some((entry) => (!category || category === entry.value) && see(entry.resource, field));
  }
  function view(key: Field | 'closed' | 'locked' | 'closedTime' | 'closedBy' | 'history') {
    if (!allowed.value || !see(resource, key)) return false;
    if (key === 'closedBy') return user.hasPermission('system:user:query') && see('systemUser', 'realName');
    if (key === 'binName' && (!user.hasPermission('basic:location:query') || !see('basicLocation', 'code', 'name'))) return false;
    if (material) return materialSource(key);
    if (isSkuField(key)) return seeVariant(key);
    if (quantities.has(key) || ['closed', 'locked', 'closedTime', 'history'].includes(key)) return true;
    if ((key === 'color' || key === 'size') && !see('productItem', key + 's')) return false;
    return see('stockFinished', key);
  }
  const order: Field[] = material ? [
    'category', 'itemCode', 'itemName', 'batch', 'color', 'spec', 'opening', 'inbound', 'outbound', 'closing', 'unit', 'binName', 'warehouseName',
  ] : [
    'itemCode', 'itemName', ...skuFields, 'batch', 'color', 'size', 'opening', 'inbound', 'outbound', 'closing', 'unit', 'po', 'spec', 'binName', 'warehouseName',
  ];
  const widths: Partial<Record<Field, number>> = { category: 96, itemCode: 160, itemName: 190, batch: 196, color: 112, size: 98, unit: 96, warehouseName: 168 };
  const fixedColumns = computed(() => order.filter(view).map((dataIndex) => ({
    dataIndex,
    title: titles[dataIndex],
    width: widths[dataIndex] || 136,
    align: quantities.has(dataIndex) ? 'right' : 'left',
    ellipsis: true,
    // 服务端汇总期间流水，再在全量授权批次上执行表头筛选和排序。
    headerQuery: true,
  })));
  const columns = ref<TableColumn[]>([]);
  function setColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (col) => baseColumns.value.some((base) => base.dataIndex === col.dataIndex));
  }
  const keywordFields: Field[] = material ? ['itemCode', 'itemName', 'batch'] : ['itemCode', 'itemName', 'batch', 'po', ...skuFields];
  const keywords = computed(() => keywordPrompt(keywordFields.filter(view).map((key) => titles[key])));
  const variants = computed(() => material
    ? (['color', 'spec'] as const).filter((key) => view(key) && materialSource(key, draft.value.category))
    : (['po', 'color', 'size', ...skuFields] as const).filter(view));
  const expanded = ref(false);
  const activeCount = computed(() => variants.value.filter((key) => draft.value[key]).length);
  const future = (date: Dayjs) => date.isAfter(dayjs(), 'month');
  const defaults = (): Filters & { month: string; warehouseId?: Id } => ({ month: dayjs().subtract(1, 'month').format('YYYY-MM') });
  const draft = ref(defaults());
  const applied = ref<Filters & Period>();
  const archives = ref<ArchiveColumn[]>([]);
  const sourceColumns = computed(() => archiveColumns(archives.value, (source, code, category) =>
    view('itemCode') && view('itemName') && see(source, code) &&
    (material ? view('category') && categories.value.some((entry) => category === entry.value) : category === '成品'),
    applied.value?.category));
  const notes = useReportNote(material ? 'stockMaterialMonthNote' : 'stockMonthNote', () =>
    (['warehouseName', 'batch', 'itemCode', 'itemName'] as const).every(view));
  const baseColumns = computed(() => [...fixedColumns.value, ...sourceColumns.value, ...notes.columns.value]);
  const columnKey = computed(() => JSON.stringify([sourceColumns.value, notes.columns.value]));
  // 混合查询保留任一档案可见的列，限定类别后不能借另一类的查看权打开表头筛选。
  const visibleColumns = computed(() => material
    ? columns.value.filter(({ dataIndex }) => materialSource(dataIndex, applied.value?.category))
    : columns.value);
  const paging = reactive<HeaderQuery & { pageNum: number; pageSize: number }>({ pageNum: 1, pageSize: PAGE_SIZE });
  const result = ref<MonthPage<Row>>();
  const total = computed(() => Number(result.value?.total || 0));
  const failed = ref(false);
  const loading = ref(false);
  const exporting = ref(false);
  const saving = ref<Operation>();
  const additional = ref<Id[]>([]);
  const batchBusy = ref(false);
  const busy = computed(() => !!saving.value || exporting.value || batchBusy.value);
  const locked = computed(() => busy.value || loading.value || !result.value || !allowed.value);
  // 混合查询中，能看某一种物料的规格不等于两种都可见。表格和详情共用裁剪结果。
  const rows = computed(() => (result.value?.list || []).filter((row) =>
    !material || !row.category || categories.value.some(({ value }) => value === row.category)
  ).map((row) => {
    const record: Row = { id: row.id };
    for (const { dataIndex } of fixedColumns.value) {
      if (material && !materialSource(dataIndex, row.category || applied.value?.category)) continue;
      if (dataIndex === 'category') record.category = row.category;
      else record[dataIndex] = row[dataIndex];
    }
    // 仅保留原行可见资料的真实主键。月结操作仍使用已查询的账期和仓库。
    if (record.warehouseName && row.warehouseId) record.warehouseId = row.warehouseId;
    if (record.binName && row.binId) record.binId = row.binId;
    return Object.assign(record, archiveValues(sourceColumns.value, row), row.note ? { note: row.note } : {}, notes.values(row));
  }));
  const list = useRecordList<Row & NoteRow>(() => rows.value, { disabled: () => locked.value });
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => undefined, () => [...visibleColumns.value, ...locations.value], () => false,
  );
  const locations = useStockLocations<Row>(() => rows.value, key =>
    allowed.value && !!result.value && !loading.value && !failed.value && view(key) && referenceVisible(key) &&
      visibleColumns.value.some(column => column.dataIndex === key)
  );
  const detailLocations = useStockLocations<Row>(() => list.current ? [list.current] : [], key =>
    list.previewOpen && !!list.current && !loading.value && view(key), 'detail'
  );
  const previewColumns = computed(() => [...baseColumns.value, ...detailLocations.value]);
  const revision = ref(0);
  let generation = 0;

  function reset() {
    if (busy.value) return;
    notes.reset();
    delete paging.headerFilters;
    delete paging.headerSort;
    draft.value = defaults();
    expanded.value = false;
    search();
  }
  function categoryChanged() {
    for (const key of ['color', 'spec'] as const) if (!materialSource(key, draft.value.category)) delete draft.value[key];
    // 切换物料类别时，不继续用另一类档案可见的颜色、规格或单位限定结果。
    if (paging.headerFilters) {
      paging.headerFilters = paging.headerFilters.filter(({ field }) => materialSource(field, draft.value.category));
      if (!paging.headerFilters.length) delete paging.headerFilters;
    }
    if (paging.headerSort && !materialSource(paging.headerSort.field, draft.value.category)) delete paging.headerSort;
    search();
  }
  function quantityChanged(key: 'hideZero' | 'abnormalOnly') {
    // 有些批次期初为负、期末为零。两个选项互斥，避免漏查异常。
    if (draft.value[key]) draft.value[key === 'hideZero' ? 'abnormalOnly' : 'hideZero'] = false;
    search();
  }
  function search() {
    if (busy.value) return;
    additional.value = [];
    const { warehouseId, month, keyword, hideZero } = draft.value;
    applied.value = undefined;
    if (warehouseId && month && allowed.value) {
      const filters: Filters = {};
      if (material && view('category') && categories.value.some((entry) => entry.value === draft.value.category))
        filters.category = draft.value.category;
      if (keywords.value.label && keyword?.trim()) filters.keyword = keyword.trim();
      for (const key of variants.value) if (draft.value[key]?.trim()) filters[key] = draft.value[key]?.trim();
      if (canCheckAbnormal.value && draft.value.abnormalOnly) filters.abnormalOnly = true;
      else if (view('closing') && hideZero) filters.hideZero = true;
      applied.value = { warehouseId, month, ...filters };
    }
    firstPage();
  }
  function firstPage() {
    paging.pageNum = 1;
    void refresh();
  }
  function page(num: number, size: number) {
    if (locked.value) return;
    paging.pageNum = paging.pageSize === size ? num : 1;
    paging.pageSize = size;
    void refresh();
  }
  const refreshNote = () => list.refreshAfterSave(() => loadPage(true));
  function refresh() {
    return loadPage(false);
  }
  async function loadPage(keepSelection: boolean) {
    if (busy.value) return;
    const token = ++generation;
    const session = captureSession();
    const current = () => generation === token && isCurrentSession(session) && allowed.value;
    if (!keepSelection) {
      list.clear();
      list.closePreview();
      list.locate(undefined);
      result.value = undefined;
    }
    failed.value = false;
    loading.value = false;
    const filters = applied.value;
    if (!filters || !allowed.value) {
      result.value = undefined;
      return;
    }
    loading.value = true;
    try {
      const { data } = await api.page(notes.params({ ...filters, ...paging }));
      if (!current()) return;
      if (data.month !== filters.month || !data.warehouseName) throw new Error('月结报表期间或仓库无效');
      const last = Math.max(1, Math.ceil(Number(data.total) / paging.pageSize));
      if (paging.pageNum > last) {
        paging.pageNum = last;
        await loadPage(keepSelection);
        return;
      }
      archives.value = data.extensionColumns || [];
      result.value = data;
    } catch (error) {
      if (!current()) return;
      failed.value = true;
      result.value = undefined;
      archives.value = [];
      errorReporter.captureError(error);
    } finally {
      if (generation === token) loading.value = false;
    }
  }

  async function exportExcel() {
    if (!can('export') || locked.value || !total.value || !applied.value) return;
    const token = generation;
    exporting.value = true;
    try {
      await api.exportExcel(notes.params({ ...applied.value, ...paging, pageNum: 1 }));
    } catch (error) {
      if (generation === token) errorReporter.captureError(error);
    } finally {
      if (generation === token) exporting.value = false;
    }
  }

  const closed = computed(() => view('closed') ? result.value?.closed : undefined);
  const periodLocked = computed(() => view('locked') && result.value?.locked === true);
  const canRevise = (action: Revision) => can(action) && view('locked') && !!closed.value && !!result.value?.canOperate &&
    (action === 'unlock' ? periodLocked.value : !periodLocked.value) &&
    (action !== 'recalculate' || (view('opening') && view('inbound') && view('outbound') && view('closing')));
  async function saveNote(body: NoteValue) {
    const row = list.single;
    const period = applied.value;
    if (!row?.note || !period || locked.value || closed.value !== false) throw new Error('请选择可维护的月结批次');
    await api.saveNote({ warehouseId: period.warehouseId, month: period.month, lotId: row.id, ...body });
  }
  const history = computed(() => view('history') ? result.value?.history || [] : []);
  const nextMonth = computed(() => view('closed') ? result.value?.nextMonth : undefined);
  const catchUp = computed(() => !!nextMonth.value && !!result.value && result.value.month > nextMonth.value && closed.value === false);
  const canClose = computed(() => can('close') && closed.value === false && !!nextMonth.value && result.value?.canOperate === true &&
    result.value.month >= nextMonth.value && result.value.month < dayjs().format('YYYY-MM'));
  const canReopen = computed(() => can('reopen') && !periodLocked.value && closed.value === true && !!nextMonth.value && result.value?.canOperate === true &&
    dayjs(result.value.month + '-01').add(1, 'month').format('YYYY-MM') === nextMonth.value);
  const hint = computed(() => {
    if (closed.value === undefined || !result.value) return '';
    if (!result.value.canOperate && (can('close') || can('reopen'))) return '当前仓库仅可查询，请核对仓库操作范围及' + (material ? '面辅料' : '款号') + '范围';
    if (periodLocked.value) return '请先解锁，再反月结或重算';
    if (closed.value) return can('reopen') && !canReopen.value ? '仅可从最后已结月逐月反月结' : '';
    if (result.value.month === dayjs().format('YYYY-MM')) return '本月仅可试算，次月起可月结';
    if (!nextMonth.value) return '暂无可结账月份';
    if (result.value.month < nextMonth.value) return '尚未到首个可结账月';
    return catchUp.value && canClose.value ? '补结将从下一结账月起逐月封账' : '试算依据当前流水，尚未封账';
  });

  let dialog: ReturnType<typeof Modal.confirm> | undefined;
  async function confirmBatch() {
    if (dialog || locked.value || !canClose.value || !can('batchClose') || !result.value || !applied.value) return;
    const { month } = result.value;
    const ids = [...new Set([applied.value.warehouseId, ...additional.value])];
    if (ids.length < 2 || ids.length > 30) {
      message.warning('含当前仓库在内请选择 2 至 30 个不同仓库');
      return;
    }
    const token = generation;
    const session = captureSession();
    const current = () => token === generation && isCurrentSession(session) && canClose.value && can('batchClose');
    batchBusy.value = true;
    try {
      const rows: (Period & { version: number; catchUp: boolean })[] = [];
      const ranges = [];
      for (const warehouseId of ids) {
        const { data } = await api.page({ warehouseId, month, pageNum: 1, pageSize: PAGE_SIZE });
        if (!current()) return;
        if (!data.canOperate || data.month !== month || data.closed !== false || !data.nextMonth || data.nextMonth > month) {
          message.warning('所选仓库存在已结、无流水或不可操作的月份，请逐仓核对');
          return;
        }
        rows.push({ warehouseId, month, version: data.version, catchUp: data.nextMonth < month });
        ranges.push(data.warehouseName + '（' + data.nextMonth + ' 至 ' + month + '）');
      }
      const prompt: ReturnType<typeof Modal.confirm> = Modal.confirm({
        title: '确认批量月结？',
        content: '将按整仓' + stockLabel + '逐月补结，任一失败全部回滚。' + ranges.join('、'),
        okText: '确认月结', cancelText: '取消',
        afterClose: () => { if (dialog === prompt) dialog = undefined; },
        async onOk() {
          if (dialog !== prompt || !current() || locked.value) return;
          batchBusy.value = true;
          try {
            await api.batchClose({ rows });
            if (current()) message.success('批量月结成功');
          } catch (error) {
            if (current()) errorReporter.captureError(error);
          } finally {
            if (token === generation) {
              batchBusy.value = false;
              dialog = undefined;
              additional.value = [];
              if (current()) void refresh();
            }
          }
        },
      });
      dialog = prompt;
    } catch (error) {
      if (current()) errorReporter.captureError(error);
    } finally {
      if (token === generation) batchBusy.value = false;
    }
  }
  function confirm(action: Operation) {
    const eligible = () => action === 'close' ? canClose.value : action === 'reopen' ? canReopen.value : canRevise(action);
    if (dialog || locked.value || !eligible() || !result.value || !applied.value) return;
    const session = captureSession();
    const token = generation;
    const { month, warehouseName, version } = result.value;
    const { warehouseId } = applied.value;
    const batch = action === 'close' && catchUp.value;
    const label = { close: batch ? '补结' : '月结', reopen: '反月结', lock: '锁月', unlock: '解锁月份', recalculate: '重算月结' }[action];
    const period = batch ? nextMonth.value + ' 至 ' + month : month;
    const impact = {
      close: '将按' + stockLabel + '库存流水封账。', reopen: '该月将恢复为试算状态。',
      lock: '锁月后禁止反结及重算。', unlock: '解锁后仍保持已月结状态。',
      recalculate: '将从所选月起逐月重算至最后已结月，不修改流水或历史单价。',
    }[action];
    const current = () => token === generation && isCurrentSession(session) && allowed.value;
    const prompt: ReturnType<typeof Modal.confirm> = Modal.confirm({
      title: '确认' + label + '？',
      content: warehouseName + ' · ' + period + '。' + impact + '操作覆盖整仓所有' + (material ? '面料和辅料' : '成品') + '，与筛选条件、页码和勾选无关。',
      okText: '确认' + label,
      okType: action === 'reopen' ? 'danger' : 'primary',
      cancelText: '取消',
      afterClose: () => { if (dialog === prompt) dialog = undefined; },
      onCancel: () => { if (dialog === prompt) dialog = undefined; },
      async onOk() {
        if (dialog !== prompt || locked.value || !current() || !eligible()) return;
        saving.value = action;
        try {
          const params = { warehouseId, month, version };
          if (action === 'close') await api.close(batch ? { ...params, catchUp: true } : params);
          else await api[action](params);
          if (current()) message.success(period + ' ' + label + '成功');
        } catch (error) {
          if (current()) errorReporter.captureError(error);
        } finally {
          if (generation === token) {
            dialog = undefined;
            saving.value = undefined;
            // 失败或断网时也只重新读取状态，绝不重放写请求。
            if (current()) void refresh();
          }
        }
      },
    });
    dialog = prompt;
  }

  function invalidate() {
    generation++;
    additional.value = [];
    batchBusy.value = false;
    dialog?.destroy();
    dialog = undefined;
    saving.value = undefined;
    exporting.value = false;
  }
  watch(columnKey, () => setColumns(baseColumns.value));
  watch(visibleColumns, (next) => {
    const visible = new Set(next.map(({ dataIndex }) => dataIndex));
    const clearSort = paging.headerSort?.field.startsWith('note_') && !visible.has(paging.headerSort.field);
    if (!notes.retain(visible) && !clearSort) return;
    if (clearSort) delete paging.headerSort;
    firstPage();
  });
  watch([() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, allowed, categories, fixedColumns], () => {
    invalidate();
    revision.value++;
    archives.value = [];
    setColumns(baseColumns.value);
    reset();
  }, { immediate: true });
  onBeforeUnmount(invalidate);
</script>

<style scoped>
  .month-report {
    min-width: 0;
    container-type: inline-size;
  }
  .month-keyword {
    width: min(254px, 100%);
  }
  .period {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px 16px;
    padding-block: 2px 12px;
    margin-bottom: 12px;
    border-bottom: 1px solid var(--di-line);
    overflow-wrap: anywhere;
  }
  .period span:not(.ant-tag), .note {
    font-size: 13px;
    color: var(--di-secondary);
  }
  .quantity, .period {
    font-variant-numeric: tabular-nums;
  }
  .closing {
    font-weight: 600;
  }
  .negative {
    color: var(--di-danger);
    font-weight: 600;
  }
  .month-history {
    max-height: min(320px, 50vh);
    overflow: auto;
    font-variant-numeric: tabular-nums;
  }
  .month-history > div {
    display: flex;
    gap: 16px;
    justify-content: space-between;
    padding: 5px 0;
  }
</style>
