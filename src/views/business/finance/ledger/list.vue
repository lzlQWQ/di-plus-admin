<template>
  <section v-if="visibleViews.length && sources.length" :key="epoch" class="ledger">
    <a-form class="query-form" :model="draft" :disabled="busy" @finish="search">
      <a-row v-if="origin" class="query-form-row">
        <a-form-item class="query-form-item">
          <a-button @click="back"><ArrowLeftOutlined />返回{{ views[origin.query.view] }}</a-button>
        </a-form-item>
        <a-form-item class="query-form-item">
          <strong class="scope">{{ origin.title }}</strong>
        </a-form-item>
      </a-row>
      <a-row class="query-form-row">
        <a-form-item v-if="!origin" class="query-form-item">
          <a-radio-group v-model:value="direction" aria-label="往来方向" button-style="solid" @change="directionChanged">
            <a-radio-button value="all">全部</a-radio-button>
            <a-radio-button v-if="receivable" :value="false">应收</a-radio-button>
            <a-radio-button v-if="payable" :value="true">应付</a-radio-button>
          </a-radio-group>
        </a-form-item>
        <a-form-item class="query-form-item" :label="view === 'OPEN' ? '原单记账期间' : '记账期间'">
          <a-range-picker
            v-model:value="dates"
            :disabled="busy || !!origin"
            value-format="YYYY-MM-DD"
            :presets="periods"
            @open-change="updatePeriods"
            @change="dateChanged"
          />
        </a-form-item>
        <a-form-item v-if="view === 'OPEN'" class="query-form-item" label="核算时点">
          <a-date-picker
            v-model:value="draft.openAsOf"
            show-time
            value-format="YYYY-MM-DD HH:mm:ss"
            placeholder="留空按当前核算"
            aria-label="核算时点（上海时间）"
            @change="search"
          />
        </a-form-item>
        <template v-if="!origin">
          <a-form-item class="query-form-item">
            <a-select
              v-model:value="draft.partnerType"
              class="partner-type"
              placeholder="往来类型"
              aria-label="往来类型"
              allow-clear
              @change="typeChanged"
            >
              <a-select-option v-for="key in partnerTypes" :key="key" :value="key">{{ partnerNames[key] }}</a-select-option>
            </a-select>
          </a-form-item>
          <a-form-item class="query-form-item">
            <a-input
              v-model:value.trim="draft.partnerName"
              class="partner"
              :maxlength="120"
              placeholder="往来单位名称或编码"
              aria-label="往来单位"
              allow-clear
            />
          </a-form-item>
          <a-form-item class="query-form-item">
            <a-input
              v-model:value.trim="draft.currencyCode"
              class="currency"
              :maxlength="64"
              placeholder="币种代码"
              aria-label="币种代码"
              allow-clear
            />
          </a-form-item>
        </template>
        <a-form-item v-if="rights.field('kind')" class="query-form-item">
          <a-select
            v-model:value="draft.kind"
            class="kind"
            placeholder="来源类型"
            aria-label="来源类型"
            :disabled="busy || !!origin?.query.kind || origin?.query.view === 'ACTIVITY'"
            allow-clear
            @change="kindChanged"
          >
            <a-select-option v-for="meta in kinds" :key="meta.kind" :value="meta.kind">{{ meta.title }}</a-select-option>
          </a-select>
        </a-form-item>
        <a-form-item v-if="canHideZero" class="query-form-item">
          <a-checkbox v-model:checked="draft.zeroHidden" @change="search">隐藏期末为零</a-checkbox>
        </a-form-item>
        <SourceFilter v-if="source" :key="source" ref="extra" :module="source" :value="draft.extensionFilter" @apply="applyDynamic" />
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit" :loading="loading"><SearchOutlined />查询</a-button>
            <a-button @click="reset"><ReloadOutlined />重置</a-button>
          </a-space>
        </a-form-item>
      </a-row>
    </a-form>
    <a-card :bordered="false" size="small">
      <a-tabs v-if="!origin" :active-key="view" size="small" @change="switchView">
        <a-tab-pane v-for="key in visibleViews" :key="key" :tab="views[key]" :disabled="busy" />
      </a-tabs>
      <div class="table-btn-block">
        <div class="table-operate-block">
          <ReportNote v-if="view === 'DETAIL'" :notes="notes" :row="list.single" :save="saveNote" :disabled="busy"
            :refresh-after-save="refreshNote" @saved="refresh" />
          <a-button v-if="allowOpen" :disabled="busy || !canOpen(list.single)" @click="list.open(list.single)">
            {{ hasDocument ? '查看原单' : '查看台账' }}
          </a-button>
          <a-button
            v-if="canExport"
            title="导出所有符合条件的记录，需同时拥有涉及原单的导出权限"
            v-privilege="'finance:ledger:export'"
            :disabled="busy || !total || !applied"
            :loading="exporting"
            @click="exportExcel"
          >
            <DownloadOutlined />导出
          </a-button>
          <span class="hint">{{ hint }}</span>
        </div>
        <div class="table-setting-block">
          <TableOperator
            :key="columnKey"
            :table-id="tableIds[view]"
            :model-value="settings"
            :refresh="refresh"
            @update:model-value="setColumns"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>
      <a-alert v-if="failed" message="往来报表加载失败，请重新查询" type="error" show-icon />
      <a-empty v-else-if="!applied" description="请先选择有效的记账期间" />
      <a-empty v-else-if="!columns.length" description="请在列设置中恢复已隐藏的列" />
      <RecordTable
        v-else
        :key="view"
        v-bind="list.table"
        :row-key="rowKey"
        :query="paging"
        size="small"
        bordered
        :columns="displayColumns"
        :data-source="rows"
        :pagination="false"
        :scroll="{ x: 'max-content' }"
        :loading="loading"
        @query-change="headerChanged"
      >
        <template #bodyCell="{ column, record, text }">
          <a v-if="column.dataIndex === linkKey && text && canOpen(record)" @click.stop="list.open(record)" @dblclick.stop>{{ text }}</a>
          <a-tag v-else-if="column.dataIndex === 'payable' && text != null" :color="text ? 'purple' : 'blue'">{{
            formatLedger(column.dataIndex, text)
          }}</a-tag>
          <a-tag v-else-if="column.dataIndex === 'eventType' && text === 'REVERSED'" color="orange">冲销</a-tag>
          <span
            v-else-if="column.align === 'right'"
            class="metric"
            :class="{ emphasis: column.dataIndex === 'closing' || column.dataIndex === 'net' }"
          >
            {{ formatLedger(column.dataIndex, text) }}
          </span>
          <template v-else-if="sourceKeys.has(column.dataIndex)">{{ extra?.display(column.dataIndex, record) || '—' }}</template>
          <template v-else>{{ formatLedger(column.dataIndex, text) }}</template>
        </template>
        <template #emptyText>{{ emptyText }}</template>
      </RecordTable>
      <div v-if="!failed && applied" class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination
          :current="paging.pageNum"
          :page-size="paging.pageSize"
          :total="total"
          :disabled="busy"
          show-less-items
          show-size-changer
          show-quick-jumper
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          @change="page"
        />
      </div>
    </a-card>
    <FinanceForm v-if="previewKind" :key="previewKind" ref="preview" :kind="previewKind" :navigation="list.navigation" preview-only />
  </section>
  <a-alert v-else-if="user.permissionsReady" type="warning" show-icon message="请检查往来报表的分组字段、来源财务单查询及金额权限" />
</template>
<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue';
  import dayjs from 'dayjs';
  import { message } from 'ant-design-vue';
  import { ArrowLeftOutlined, DownloadOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useRecordList } from '/@/components/framework/record-list';
  import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import SourceFilter from '/@/components/business/design/source-filter.vue';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import { usePartyFields, usePartyTable } from '/@/components/business/partner/party-fields';
  import ReportNote from '/@/components/business/report-note/index.vue';
  import { useReportNote, type NoteValue } from '/@/components/business/report-note/notes';
  import FinanceForm from '/@/components/business/finance/form.vue';
  import type { Kind } from '/@/api/business/finance/finance-api';
  import { partnerNames } from '/@/api/business/finance/finance-model';
  import { ledgerApi } from '/@/api/business/finance/ledger-api';
  import {
    ledgerAccess,
    ledgerColumns,
    kindMeta,
    sourceMeta,
    views,
    drilldown,
    periodIssue,
    requestFor,
    rowKey,
    formatLedger,
    type LedgerView,
    type LedgerRow,
    type LedgerQuery,
    type Partner,
  } from '/@/api/business/finance/ledger-model';

  const tables = TABLE_ID_CONST.BUSINESS;
  const tableIds = {
    BALANCE: tables.FINANCE_BALANCE,
    ACTIVITY: tables.FINANCE_TURNOVER,
    DETAIL: tables.FINANCE_LEDGER,
    QUARTER: tables.FINANCE_QUARTER,
    DOCUMENT: tables.FINANCE_LEDGER_DOCUMENT,
    OPEN: tables.FINANCE_LEDGER_OPEN,
    SEASON: tables.FINANCE_LEDGER_SEASON,
  };
  const user = useUserStore(),
    rights = ledgerAccess(user);
  const visibleViews = computed(() => (Object.keys(views) as LedgerView[]).filter(rights.allowed));
  const sources = computed(() => sourceMeta.filter((m) => rights.source(m.kind)));
  const receivable = computed(() => sources.value.some((m) => !m.payable));
  const payable = computed(() => sources.value.some((m) => m.payable));
  const preview = ref<InstanceType<typeof FinanceForm>>(),
    previewKind = ref<Kind>();
  const extra = ref<InstanceType<typeof SourceFilter>>();
  async function saveNote(value: NoteValue) {
    if (!list.single || busy.value || view.value !== 'DETAIL') throw new Error('请重新选择往来流水');
    await ledgerApi.saveNote({ id: list.single.id, ...value });
  }
  async function refreshNote() {
    if (busy.value || !list.single || view.value !== 'DETAIL') throw new Error('请重新选择往来流水');
    const key = rowKey(list.single);
    await list.refreshAfterSave(() => load(key, true), key);
    await nextTick();
    if (failed.value || view.value !== 'DETAIL' || !list.single || rowKey(list.single) !== key) {
      throw new Error('该流水已不在当前查询结果中');
    }
  }
  const epoch = ref(0),
    loading = ref(false),
    exporting = ref(false),
    failed = ref(false);
  const busy = computed(() => loading.value || exporting.value || !!preview.value?.visible || !!preview.value?.busy);
  const view = ref<LedgerView>('BALANCE');
  const notes = useReportNote('financeLedgerNote', () => view.value === 'DETAIL');
  const hint = computed(
    () =>
      ({
        BALANCE: '按方向、往来单位和币种分列，仅汇总可查看的已记账流水',
        ACTIVITY: '按来源类型汇总，增加额减去减少额为发生净额',
        DETAIL: '按记账时间计算余额，冲销另列。选择来源类型可筛选动态字段',
        QUARTER: '按记账日自然季度对账，首尾季度只统计所选期间，与款号季节无关',
        DOCUMENT: '按原单汇总记账和冲销，期初含所选期间之前的流水，可打开原单',
        OPEN: `按原单过账日筛选，扣除${applied.value?.openAsOf ? '截至 ' + applied.value.openAsOf + '（上海时间）' : '当前'}有效的收付款和核销，未扣草稿`,
        SEASON: '按过账时对账行的款号季节分列。历史未留存或无明确款号的金额单列，冲销沿用过账季节',
      })[view.value]
  );
  const draft = ref<Partial<LedgerQuery>>({});
  const applied = ref<LedgerQuery>();
  const canExport = computed(() => rights.canExport(view.value, applied.value?.kind, applied.value?.payable, applied.value?.partnerType));
  const origin = ref<{ query: LedgerQuery; title: string; detail: LedgerQuery; key: string }>();
  const direction = ref<boolean | 'all'>('all');
  const partnerTypes = computed(() =>
    (['CUSTOMER', 'SUPPLIER', 'FACTORY'] as Partner[]).filter((k) =>
      k === 'CUSTOMER' ? receivable.value && direction.value !== true : payable.value && direction.value !== false
    )
  );
  const kinds = computed(() =>
    sources.value.filter(
      (m) =>
        rights.forView(view.value, m.kind) &&
        (direction.value === 'all' || m.payable === direction.value) &&
        (!draft.value.partnerType || m.payable === (draft.value.partnerType !== 'CUSTOMER'))
    )
  );
  const source = computed(() => (view.value === 'DETAIL' && rights.detail(draft.value.kind) ? kindMeta(draft.value.kind)?.resource : undefined));
  const canHideZero = computed(() => ['BALANCE','QUARTER','DOCUMENT','SEASON'].includes(view.value) && rights.field('closing'));
  const dates = ref<[string, string] | null>();
  const periods = ref<{ label: string; value: dayjs.Dayjs[] }[]>([]);
  function updatePeriods() {
    const today = dayjs(),
      month = today.startOf('month'),
      quarter = month.subtract(month.month() % 3, 'month');
    periods.value = [
      { label: '今天', value: [today, today] },
      { label: '本月', value: [month, today] },
      { label: '上月', value: [month.subtract(1, 'month'), month.subtract(1, 'day')] },
      { label: '本季度', value: [quarter, today] },
      { label: '上季度', value: [quarter.subtract(3, 'month'), quarter.subtract(1, 'day')] },
      { label: '今年', value: [today.startOf('year'), today] },
      { label: '去年', value: [today.subtract(1, 'year').startOf('year'), today.subtract(1, 'year').endOf('year')] },
    ];
  }
  updatePeriods();
  function dateChanged(_: unknown, values?: (string | null)[] | null) {
    dates.value = values?.[0] && values[1] ? [values[0], values[1]] : null;
    search();
  }
  function directionChanged() {
    if (draft.value.partnerType && !partnerTypes.value.includes(draft.value.partnerType)) draft.value.partnerType = undefined;
    typeChanged();
  }
  function typeChanged() {
    if (draft.value.kind && !kinds.value.some((m) => m.kind === draft.value.kind)) {
      draft.value.kind = undefined;
      return kindChanged();
    }
    search();
  }
  function kindChanged() {
    draft.value.extensionFilter = undefined;
    if (paging.headerSort && sourceKeys.value.has(paging.headerSort.field)) paging.headerSort = undefined;
    search();
  }
  function applyDynamic(value?: string) {
    draft.value.extensionFilter = value;
    search();
  }
  const paging = reactive<HeaderQuery & { pageNum: number; pageSize: number }>({ pageNum: 1, pageSize: PAGE_SIZE });
  const sourceKeys = computed(() => new Set(extra.value?.columns.map((c) => c.dataIndex)));
  const base = computed<TableColumn[]>(() => [
    ...ledgerColumns(view.value, rights),
    ...(source.value ? extra.value?.columns ?? [] : []).map((c) => ({ ...c, headerQuery: c.headerFilterGroup ? true : c.headerQuery })),
    ...notes.columns.value,
  ]);
  const columnKey = computed(() => [
    epoch.value, view.value, source.value, ...base.value.map((c) => c.dataIndex + ':' + c.title),
    ...(extra.value?.columns ?? []).map((c) => c.headerFilterGroup),
  ].join('/'));
  const columns = ref<TableColumn[]>([]);
  function setColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (c) => base.value.some((col) => col.dataIndex === c.dataIndex));
  }
  watch(columnKey, () => setColumns(base.value), { immediate: true });
  const rows = ref<LedgerRow[]>([]),
    total = ref(0);
  const {
    settings, columns: displayColumns, visible: referenceVisible, changed: referenceSettingsChanged,
  } = usePartyTable<LedgerRow, TableColumn>(
    () => columns.value, () => columns.value, () => ({
      partnerName: parties.value,
      number: documentFields.flatMap(({ enabled, fields }) =>
        enabled() && !fields.loading.value && !fields.failed.value ? fields.columns.value : []
      ),
    })
  );
  const parties = usePartyFields(
    () => rows.value,
    (type): boolean => !loading.value && !failed.value && rights.allowed(view.value) && ['partnerId', 'partnerType', 'partnerName'].every(rights.field) &&
      referenceVisible('partnerName') &&
      sources.value.some((meta) => rights.forView(view.value, meta.kind) && meta.payable === (type !== 'CUSTOMER')),
    (row) => (!row.kind || rights.forView(view.value, row.kind)) &&
      (row.payable == null || row.payable === (row.partnerType !== 'CUSTOMER'))
  );
  const hasDocument = computed(() => ['DETAIL', 'OPEN', 'DOCUMENT'].includes(view.value));
  // 明细已选单据类型时沿用原有可筛选扩展列。混合原单按类型分批，只用可下钻的单头主键。
  const documentFields = sourceMeta.map((meta) => {
    const documents = computed(() => rows.value.filter((row) => row.kind === meta.kind && row.documentId && row.number));
    const enabled = (): boolean => !source.value && !failed.value && hasDocument.value && rights.allowed(view.value) &&
      rights.detail(meta.kind) && rights.forView(view.value, meta.kind) &&
      !loading.value && referenceVisible('number') && documents.value.length > 0;
    const fields = useReferenceFields<LedgerRow>({
      source: meta.resource, label: meta.title, slot: 'ledgerDocument', enabled,
      rows: () => documents.value,
      id: (row) => row.kind === meta.kind && row.number ? row.documentId : undefined,
    });
    return { enabled, fields };
  });
  const linkKey = computed(() => (hasDocument.value ? 'number' : 'partnerName'));
  const allowOpen = computed(
    () => view.value !== 'SEASON' && rights.allowed('DETAIL') && (hasDocument.value ? rights.field('kind') && rights.field('number') : rights.field('partnerId'))
  );
  const emptyText = computed(() => (origin.value ? '本期没有匹配的记账流水，期初余额来自更早的流水' : '暂无符合条件的往来记录'));
  function canOpen(row?: LedgerRow) {
    if (!row || !applied.value || !allowOpen.value) return false;
    return hasDocument.value ? !!(row.number && row.documentId && rights.detail(row.kind)) : !!drilldown(row, applied.value, rights);
  }
  const list = useRecordList(() => rows.value, {
    key: rowKey,
    disabled: () => loading.value || exporting.value || !!preview.value?.busy,
    isOpen: () => !!preview.value?.visible,
    beforeLeave: (row) => !preview.value?.visible || (canOpen(row) && preview.value.requestClose()),
    open: openRow,
  });
  async function openRow(row: LedgerRow) {
    if (!applied.value || !canOpen(row)) return;
    if (hasDocument.value) {
      const key = generation;
      previewKind.value = row.kind;
      await nextTick();
      if (generation === key && canOpen(row) && row.documentId) await preview.value?.showModal(row.documentId);
      return;
    }
    const detail = drilldown(row, applied.value, rights);
    if (!detail) return;
    origin.value = {
      query: applied.value,
      detail,
      key: rowKey(row),
      title: [row.partnerName, partnerNames[row.partnerType!], row.currencyCode, row.payable ? '应付' : '应收', row.quarter]
        .filter(Boolean)
        .join(' · '),
    };
    setQuery(detail);
  }
  function back() {
    if (!origin.value || busy.value) return;
    const { query, key } = origin.value;
    origin.value = undefined;
    setQuery(query, key);
  }
  function setQuery(query: LedgerQuery, locate?: string) {
    notes.reset();
    view.value = query.view;
    direction.value = query.payable ?? 'all';
    dates.value = [query.startDate, query.endDate];
    draft.value = { ...query };
    Object.assign(paging, { pageNum: query.pageNum, pageSize: query.pageSize, headerFilters: query.headerFilters, headerSort: query.headerSort });
    applied.value = query;
    void load(locate);
  }
  function reset() {
    if (origin.value) return setQuery({ ...origin.value.detail, pageSize: paging.pageSize });
    const today = dayjs();
    setQuery({
      view: view.value,
      startDate: today.startOf('year').format('YYYY-MM-DD'),
      endDate: today.format('YYYY-MM-DD'),
      pageNum: 1,
      pageSize: paging.pageSize,
    });
  }
  function switchView(key: LedgerView) {
    if (busy.value || origin.value || !visibleViews.value.includes(key)) return;
    notes.reset();
    view.value = key;
    draft.value.openAsOf = undefined;
    if (draft.value.kind && !rights.forView(key, draft.value.kind)) draft.value.kind = undefined;
    paging.headerFilters = [];
    paging.headerSort = undefined;
    if (!canHideZero.value) draft.value.zeroHidden = undefined;
    draft.value.extensionFilter = undefined;
    search();
  }
  function clearRows() {
    list.clear();
    list.locate(undefined);
    rows.value = [];
    total.value = 0;
    failed.value = false;
  }
  function search() {
    if (preview.value?.visible || preview.value?.busy || exporting.value) return;
    const issue = periodIssue(dates.value?.[0], dates.value?.[1], view.value === 'OPEN' ? draft.value.openAsOf : undefined);
    if (issue || !dates.value) {
      generation++;
      loading.value = false;
      clearRows();
      applied.value = undefined;
      if (issue) message.warning(issue);
      return;
    }
    paging.pageNum = 1;
    applied.value = {
      ...draft.value,
      ...paging,
      view: view.value,
      payable: direction.value === 'all' ? undefined : direction.value,
      startDate: dates.value[0],
      endDate: dates.value[1],
    };
    void load();
  }
  function page(pageNum: number, pageSize: number) {
    if (busy.value) return;
    paging.pageNum = pageSize === paging.pageSize ? pageNum : 1;
    paging.pageSize = pageSize;
    refresh();
  }
  function headerChanged() {
    if (busy.value) {
      paging.headerFilters = applied.value?.headerFilters;
      paging.headerSort = applied.value?.headerSort;
      return;
    }
    paging.pageNum = 1;
    refresh();
  }
  function refresh() {
    if (!busy.value) void load();
  }
  let generation = 0;
  async function load(locate?: string, keepRows = false) {
    const key = ++generation,
      session = captureSession();
    const current = () => key === generation && isCurrentSession(session) && rights.allowed(view.value);
    if (!keepRows) clearRows();
    loading.value = false;
    if (!applied.value || !sources.value.length) return;
    const query = requestFor(
      notes.params({ ...applied.value, noteFilter: undefined, noteSort: undefined, noteAsc: undefined, ...paging }),
      rights,
      extra.value?.columns
    );
    if (!query) {
      failed.value = true;
      return;
    }
    loading.value = true;
    try {
      const { data } = await ledgerApi.page(query);
      if (!current()) return;
      const last = Math.max(1, Math.ceil(data.total / query.pageSize));
      if (query.pageNum > last) {
        paging.pageNum = last;
        await load(locate, keepRows);
        return;
      }
      rows.value = data.list;
      total.value = Number(data.total);
      applied.value = query;
      if (locate && !keepRows) list.locate(locate);
    } catch {
      if (!current()) return;
      if (keepRows) clearRows();
      failed.value = true;
      errorReporter.captureError(new Error('往来报表查询失败'));
    } finally {
      if (key === generation) loading.value = false;
    }
  }
  async function exportExcel() {
    if (busy.value || !total.value || !applied.value || !canExport.value) return;
    const { sourceSort, sourceAsc, headerSort } = applied.value;
    const order = sourceSort && sourceAsc != null ? { field: sourceSort, asc: sourceAsc } : headerSort;
    const query = requestFor({ ...applied.value, pageNum: 1, headerSort: order }, rights, extra.value?.columns);
    if (!query) return;
    const key = generation;
    exporting.value = true;
    try {
      await ledgerApi.exportExcel(query);
    } catch {
      if (key === generation) errorReporter.captureError(new Error('往来报表导出失败'));
    } finally {
      if (key === generation) exporting.value = false;
    }
  }
  watch(
    [
      () => user.loginStamp,
      () => user.permissionVersion,
      () => user.fieldPermissionMap,
      () => visibleViews.value.join(),
      () => sources.value.map((m) => m.kind).join(),
    ],
    () => {
      ++generation;
      ++epoch.value;
      clearRows();
      applied.value = undefined;
      origin.value = undefined;
      previewKind.value = undefined;
      loading.value = exporting.value = false;
      paging.pageSize = PAGE_SIZE;
      view.value = visibleViews.value[0] ?? 'BALANCE';
      reset();
    },
    { immediate: true }
  );
  onBeforeUnmount(() => {
    generation++;
  });
</script>
<style scoped>
  .ledger {
    min-width: 0;
    container-type: inline-size;
  }
  .query-form-item :deep(.ant-picker-range) {
    width: min(258px, 100%);
  }
  .partner-type,
  .currency {
    width: 112px;
  }
  .partner {
    width: 198px;
  }
  .kind {
    width: 160px;
  }
  .hint {
    font-size: 13px;
    color: var(--di-secondary);
    overflow-wrap: anywhere;
  }
  .scope {
    overflow-wrap: anywhere;
  }
  .metric {
    font-variant-numeric: tabular-nums;
  }
  .emphasis {
    font-weight: 600;
  }
  @container (max-width:560px) {
    .hint {
      display: none;
    }
  }
</style>
