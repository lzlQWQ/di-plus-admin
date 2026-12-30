<template>
  <div v-if="allowed" class="report-grid">
    <div class="table-btn-block">
      <div class="table-operate-block">
        <a-button v-if="canDrill" :disabled="!canOpenSingle" @click="openSingle">
          {{ nextLevel === 'lots' ? '批次明细' : '批次流水' }}
        </a-button>
        <a-button
          v-if="canExport"
          :disabled="loading || failed || !total || !baseColumns.length"
          :loading="exporting"
          title="按已查询的条件导出所有页"
          @click="exportExcel"
          ><DownloadOutlined />{{ level === 'events' ? '导出流水' : level === 'lots' ? '导出批次' : '导出' }}</a-button
        >
        <WarningPurchasePanel v-if="kind === 'warning' && level === 'main'" :rows="loading ? [] : list.targets" />
        <FinishedLots v-if="isFinished" :rows="loading ? [] : list.targets" :query="query" @reload-list="refresh" />
        <slot name="actions" />
        <span v-if="note" class="grid-note">{{ note }}</span>
        <ReportNote v-if="notes.active.value" :notes="notes" :row="list.single" :save="saveNote"
          :batch="batch" :save-batch="isFinished ? saveBatch : undefined"
          :disabled="loading || exporting" @saved="refresh" />
      </div>
      <div class="table-setting-block">
        <TableOperator
          v-if="baseColumns.length"
          :key="operatorKey"
          embedded
          :table-id="tableId"
          :model-value="settings"
          :show-fullscreen="level === 'main'"
          :refresh="refresh"
          @preferences="preferences = $event"
        />
      </div>
    </div>
    <a-alert v-if="failed" message="读取失败，请刷新重试" type="error" show-icon />
    <a-empty v-else-if="!baseColumns.length" description="暂无可查看的字段" />
    <a-empty v-else-if="!columns.length" description="所有列已隐藏，请在列设置中恢复" />
    <RecordTable
      v-else
      v-bind="canDrill || isFinished || notes.fields.value.length ? list.table : {}"
      :empty-hint="emptyHint"
      row-key="id"
      :columns="columns"
      :query="paging"
      :data-source="rows"
      :loading="loading"
      :pagination="false"
      size="small"
      bordered
      :scroll="{ x: 'max-content' }"
      @query-change="search"
    >
      <template #bodyCell="{ column, text, record }">
        <a v-if="column.dataIndex === link && text" @click.stop="list.open(record)" @dblclick.stop>{{ text }}</a>
        <a-tag v-else-if="column.dataIndex === 'warningStatus' && text" :color="warningColor(text)">{{ text }}</a-tag>
        <span
          v-else-if="column.align === 'right'"
          class="quantity"
          :class="{ emphasis: ['available', 'closing', 'runningBalance'].includes(column.dataIndex) }"
        >
          <a-typography-text
            v-if="column.dataIndex === 'delta' && text != null"
            :type="displayDecimal(text).startsWith('-') ? 'danger' : displayDecimal(text) === '0' ? undefined : 'success'"
            >{{ signed(text) }}</a-typography-text
          >
          <template v-else>{{ displayDecimal(text) }}</template>
        </span>
        <template v-else>{{ text || '—' }}</template>
      </template>
      <template #emptyText>
        <a-empty v-if="!loading" :description="emptyText" />
        <div v-if="!loading && emptyHint" class="record-empty-hint">{{ emptyHint }}</div>
      </template>
    </RecordTable>
    <div v-if="baseColumns.length && !failed" class="query-table-page">
      <span v-if="canDrill || isFinished || notes.fields.value.length" class="record-count">已选 {{ list.selected.length }} 条</span>
      <a-pagination
        :current="paging.pageNum"
        :page-size="paging.pageSize"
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
  </div>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
  import { DownloadOutlined } from '@ant-design/icons-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { displayDecimal } from '/@/lib/decimal';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useRecordList } from '/@/components/framework/record-list';
  import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { mergeColumn, type SavedColumn } from '/@/components/support/table-operator/table-column-merge';
  import { stockReportApi, type ArchiveColumn, type ReportKind, type ReportFilters, type StockRow, type StockEvent } from '/@/api/business/stock/stock-report-api';
  import { archiveColumns, archiveSource, archiveValues } from '../archive-columns';
  import ReportNote from '/@/components/business/report-note/index.vue';
  import { useReportNote, type NoteChange, type NoteRow, type NoteValue } from '/@/components/business/report-note/notes';
  import { reportConfig, columnsFor, filterConditions, reportFields, type ReportLevel } from '../report-fields';
  import { useReportAccess } from '../report-permissions';
  import WarningPurchasePanel from './warning-purchase-panel.vue';
  import FinishedLots from '/@/components/business/stock/components/finished-lots.vue';

  const props = defineProps<{
    kind: ReportKind;
    level: ReportLevel;
    filters: ReportFilters;
    parentId?: string;
    category?: StockRow['category'];
    note?: string;
    expanded?: boolean;
  }>();
  const emit = defineEmits<{ open: [row: StockRow]; clear: [] }>();
  const { kind, level } = props;
  const emptyHint = level !== 'main' ? undefined
    : kind === 'tool' ? '工具台账汇总已过账的工具收发、调拨和盘点流水'
    : kind === 'consume' ? '易耗品台账汇总已过账的易耗品收发、调拨和盘点流水'
    : undefined;
  const isFinished = kind === 'finished' && level === 'main';
  const config = reportConfig[kind];
  const tables = TABLE_ID_CONST.BUSINESS;
  const tableId =
    level === 'events'
      ? tables.STOCK_EVENTS
      : level === 'main' || kind === 'finished'
      ? config.tableId
      : {
          tool: tables.STOCK_TOOL_LOTS,
          consume: tables.STOCK_CONSUME_LOTS,
          warning: tables.STOCK_WARNING_LOTS,
          report: tables.STOCK_REPORT_LOTS,
          summary: tables.STOCK_SUMMARY_LOTS,
        }[kind];
  const user = useUserStore();
  const api = stockReportApi(kind);
  const { allowed, view, sourceView } = useReportAccess(kind);
  const canExport = computed(() => allowed.value && user.hasPermission('stock:' + kind + ':export'));
  const fixedColumns = computed(() => columnsFor(kind, level, (key) => sourceView(key, props.category)));
  const archives = ref<ArchiveColumn[]>([]);
  const sourceColumns = computed(() => archiveColumns(archives.value, (resource, code, category) =>
    level !== 'events' && sourceView('itemCode', category) && sourceView('itemName', category) &&
    (kind === 'finished' || sourceView('category', category)) && user.canViewField(resource, code), props.category));
  const notes = useReportNote(config.resource === 'stockTool' || config.resource === 'stockConsume' ? undefined : `${config.resource}Note`, () =>
    (level === 'lots' || kind === 'finished' && level === 'main') &&
    (['warehouseName', 'batch', 'itemCode', 'itemName'] as const).every(key => sourceView(key, props.category)));
  const baseColumns = computed(() => [...fixedColumns.value, ...sourceColumns.value, ...notes.columns.value]);
  const fixedKey = computed(() => fixedColumns.value.map((c) => c.dataIndex).join(','));
  // 档案列和备注列分批返回时只重算当前授权列，不重新挂载工具栏或读取个人设置。
  const operatorKey = computed(() => JSON.stringify([tableId, user.loginStamp, user.permissionVersion]));
  const preferences = ref<SavedColumn[]>([]);
  const settings = computed(() => mergeColumn(baseColumns.value.map(c => ({ ...c })), preferences.value).newColumns);
  const columns = computed(() => settings.value.filter(c => c.showFlag));
  const nextLevel = level === 'main' && kind !== 'finished' ? 'lots' : 'events';
  const canDrill = computed(
    () => allowed.value && level !== 'events' && reportFields(kind, nextLevel).some((key) => sourceView(key, props.category))
  );
  const link = computed(() => canDrill.value && ['batch', 'itemCode', 'itemName'].find((key) => columns.value.some((c) => c.dataIndex === key)));
  const emptyText = computed(() => {
    if (level === 'events') return '该批次在所选期间暂无流水';
    if (level === 'lots') return '当前条件下没有可见批次';
    if (kind === 'warning' && !props.filters.warningStatus && view('warningStatus')) return '当前条件下没有库存预警';
    return '当前条件下暂无记录';
  });

  function warningColor(value: string) {
    return value === '低于下限' ? 'red' : value === '高于上限' ? 'orange' : 'green';
  }
  function signed(value: string) {
    const number = displayDecimal(value);
    return /^(?!0$)\d/.test(number) ? '+' + number : number;
  }

  const rows = ref<(StockRow & StockEvent & NoteRow)[]>([]);
  const paging = reactive<{ pageNum: number; pageSize: number } & HeaderQuery>({ pageNum: 1, pageSize: PAGE_SIZE });
  const loading = ref(false),
    exporting = ref(false),
    failed = ref(false),
    total = ref(0);
  const list = useRecordList(() => rows.value, {
    disabled: () => loading.value || !(canDrill.value || isFinished || notes.fields.value.length),
    open: (row) => { if (canDrill.value) emit('open', row); },
    isOpen: () => !!props.expanded,
  });
  const navigation = computed(() => list.navigation);
  const canOpenSingle = computed(() => canDrill.value && !loading.value && !!list.single);
  function openSingle() {
    if (canOpenSingle.value && list.single) void list.open(list.single);
  }
  const batch = computed(() => {
    if (!isFinished || list.targets.length <= 1 || list.targets.some((row) => !row.note)) return undefined;
    const showColor = sourceView('color', props.category);
    const showSize = sourceView('size', props.category);
    return list.targets.map((row) => {
      const summary = [row.itemCode, showColor && row.color, showSize && row.size].filter(Boolean).join(' · ');
      return {
        id: row.id,
        note: row.note!,
        label: [row.warehouseName, summary, row.batch].filter(Boolean).join(' · '),
        summary,
        detail: [row.batch, row.warehouseName].filter(Boolean).join(' · '),
      };
    });
  });
  defineExpose({ navigation, loading, resetHeaders, canOpenSingle, openSingle });

  function resetHeaders() {
    notes.reset();
    delete paging.headerFilters;
    delete paging.headerSort;
  }
  function search() {
    paging.pageNum = 1;
    void refresh();
  }
  function pageParams() {
    // 查询和导出均在序列化前移除其他类别的条件，不依赖 Vue 监听器触发顺序。
    const keep = (key: string) => !archiveSource(key) || !!archiveSource(key, props.category);
    if (paging.headerFilters?.some(({ field }) => !keep(field))) {
      paging.headerFilters = paging.headerFilters.filter(({ field }) => keep(field));
    }
    if (paging.headerSort && !keep(paging.headerSort.field)) delete paging.headerSort;
    const { pageNum, pageSize, headerFilters, headerSort } = paging;
    return {
      pageNum,
      pageSize,
      ...(headerFilters?.length ? { headerFilters: headerFilters.map(({ field, value }) => ({ field, value })) } : {}),
      ...(headerSort ? { headerSort: { ...headerSort } } : {}),
    };
  }

  function page(num: number, size: number) {
    paging.pageNum = size === paging.pageSize ? num : 1;
    paging.pageSize = size;
    void refresh();
  }
  const query = () => notes.params({
    ...filterConditions(kind, props.filters, view),
    ...pageParams(),
    ...(level === 'lots' ? { groupKey: props.parentId } : {}),
  });
  async function saveNote(body: NoteValue) {
    const row = list.single;
    if (!row?.note || !notes.active.value || loading.value || exporting.value) throw new Error('请选择有效的库存批次');
    await api.saveNote({ lotId: row.id, ...(level === 'lots' ? { groupKey: props.parentId } : {}), ...body });
  }
  async function saveBatch(changes: NoteChange[]) {
    if (!batch.value || !notes.active.value || loading.value || exporting.value || !changes.length ||
      changes.some((c) => !batch.value?.some((row) => row.id === c.id && row.note.version === c.version))) {
      throw new Error('请选择有效的成品批次');
    }
    const [first, ...additional] = changes.map(({ id, version, extensions }) => ({ lotId: id, version, extensions }));
    await api.saveNote({ ...first, ...(additional.length ? { additional } : {}) });
  }
  function eventQuery() {
    const { dateStart, dateEnd, endTime } = query();
    return { pageNum: paging.pageNum, pageSize: paging.pageSize, lotId: props.parentId!, dateStart, dateEnd, endTime };
  }
  let generation = 0;
  async function refresh() {
    const token = ++generation;
    const session = captureSession();
    const current = () => token === generation && isCurrentSession(session) && allowed.value;
    failed.value = false;
    list.clear();
    list.locate(undefined);
    emit('clear');
    if (!allowed.value || !baseColumns.value.length || (level !== 'main' && !props.parentId)) {
      rows.value = [];
      total.value = 0;
      loading.value = false;
      return;
    }
    loading.value = true;
    try {
      const { data } = level === 'events' ? await api.events(eventQuery()) : await api.page(query());
      if (!current()) return;
      total.value = Number(data.total);
      const last = Math.max(1, Math.ceil(total.value / paging.pageSize));
      if (paging.pageNum > last) {
        paging.pageNum = last;
        await refresh();
        return;
      }
      archives.value = level === 'events' ? [] : data.extensionColumns || [];
      rows.value = data.list.map(({ extensions, ...row }) => ({
        ...row,
        ...archiveValues(sourceColumns.value, { extensions, category: (row as StockRow).category }),
      }));
    } catch {
      if (!current()) return;
      failed.value = true;
      archives.value = [];
      rows.value = [];
      total.value = 0;
      errorReporter.captureError(new Error(config.title + '加载失败'));
    } finally {
      if (generation === token) loading.value = false;
    }
  }

  async function exportExcel() {
    if (!canExport.value || loading.value || exporting.value || failed.value || !total.value || !baseColumns.value.length) return;
    if (level !== 'main' && !props.parentId) return;
    exporting.value = true;
    try {
      await api.exportExcel({ ...(level === 'events' ? eventQuery() : query()), pageNum: 1 });
    } catch {
      errorReporter.captureError(new Error(config.title + '导出失败'));
    } finally {
      exporting.value = false;
    }
  }

  watch(operatorKey, () => { preferences.value = []; });
  // 用户隐藏列或来源撤权后，不再携带无法看到和清除的条件。
  watch(columns, (next) => {
    const visible = new Set(next.map((column) => column.dataIndex));
    const retained = paging.headerFilters?.filter(({ field }) => visible.has(field));
    const clearSort = paging.headerSort && !visible.has(paging.headerSort.field);
    if (!notes.retain(visible) && retained?.length === paging.headerFilters?.length && !clearSort) return;
    paging.headerFilters = retained;
    if (clearSort) delete paging.headerSort;
    search();
  });
  watch([fixedKey, () => props.parentId, () => user.permissionVersion, () => user.loginStamp], () => {
    archives.value = [];
    resetHeaders();
  });
  watch(
    [allowed, fixedKey, () => props.filters, () => props.parentId, () => user.permissionVersion, () => user.loginStamp],
    () => {
      rows.value = [];
      total.value = 0;
      paging.pageNum = 1;
      void refresh();
    },
    { immediate: true }
  );
  onBeforeUnmount(() => generation++);
</script>

<style scoped>
  .report-grid {
    min-width: 0;
  }
  .quantity {
    font-variant-numeric: tabular-nums;
  }
  .emphasis {
    font-weight: 600;
  }
  .grid-note {
    color: var(--di-secondary);
    line-height: 1.6;
    font-size: 13px;
    overflow-wrap: anywhere;
  }
</style>
