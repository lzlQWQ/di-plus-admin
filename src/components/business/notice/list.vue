<template>
  <section v-if="can('query')" class="notice-list">
    <a-form class="query-form" :model="query" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="view('status')" class="query-form-item">
          <a-radio-group v-model:value="query.status" aria-label="单据状态" button-style="solid" @change="search">
            <a-radio-button value="">全部</a-radio-button>
            <a-radio-button v-for="status in statuses" :key="status" :value="status">{{ states[status] }}</a-radio-button>
          </a-radio-group>
        </a-form-item>
        <a-form-item v-if="view('number')" class="query-form-item">
          <a-input v-model:value.trim="query.keyword" placeholder="搜索单据编号" aria-label="单据编号" allow-clear :maxlength="100" />
        </a-form-item>
        <a-form-item v-if="view('sourceType')" class="query-form-item">
          <a-select
            v-model:value="query.sourceType"
            aria-label="来源类型"
            placeholder="来源类型"
            style="width: 134px"
            allow-clear
            @change="sourceChanged"
          >
            <a-select-option v-for="type in availableSources()" :key="type" :value="type">{{ sources[type] }}</a-select-option>
          </a-select>
        </a-form-item>
        <a-form-item v-if="view('sourceId') && query.sourceType" class="query-form-item">
          <CommonSelect
            v-model:value="query.sourceId"
            type="notice"
            remote-search
            :params="sourceParams"
            aria-label="来源单"
            placeholder="搜索来源单"
            class="reference"
            :historical-labels="{}"
            @change="search"
          />
        </a-form-item>
        <a-form-item v-if="view('warehouseId')" class="query-form-item">
          <CommonSelect
            v-model:value="query.warehouseId"
            type="notice"
            remote-search
            :params="warehouseParams"
            aria-label="发料仓"
            placeholder="发料仓"
            class="reference"
            :historical-labels="{}"
            @change="search"
          />
        </a-form-item>
        <a-form-item v-if="view('date')" class="query-form-item" label="开单日期">
          <a-range-picker v-model:value="dates" value-format="YYYY-MM-DD" @change="dateChange" />
        </a-form-item>
        <FilterPins />
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button html-type="submit" type="primary" :loading="loading"><SearchOutlined />查询</a-button>
            <a-button @click="reset"><ReloadOutlined />重置</a-button>
            <a-button v-if="searchable.length" type="link" :aria-expanded="expanded" @click="expanded = !expanded">
              动态筛选{{ activeCount ? '（' + activeCount + '）' : '' }} <UpOutlined v-if="expanded" /><DownOutlined v-else />
            </a-button>
            <FilterSettings :base="baseFilters" @apply="applyDefaults" />
          </a-space>
        </a-form-item>
      </a-row>
      <FieldFilters v-show="expanded" inline-pins @change="query.extensionFilter = $event" />
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="canCreate" type="primary" :disabled="blocked" @click="create()"><PlusOutlined />新建</a-button>
          <a-button :disabled="blocked || !list.single" @click="list.open(list.single)">详情</a-button>
          <a-button v-if="canCreate" :disabled="blocked || !list.single" @click="create(list.single)">复制新增</a-button>
          <a-button
            v-for="op in operations"
            :key="op"
            :danger="op === 'delete' || op === 'void'"
            :disabled="!canExecute(op)"
            :title="hint(op)"
            @click="execute(op)"
            >{{ actions[op] }}</a-button
          >
          <a-button v-if="canHistory" :disabled="blocked || !list.single" :loading="historyLoading" @click="history">变更记录</a-button>
          <a-button v-if="canImport" v-privilege="meta.permission + 'import'" :disabled="blocked || editing" :loading="opening" @click="openImport"
            >导入</a-button
          >
          <a-button
            v-if="can('export')"
            v-privilege="meta.permission + 'export'"
            :disabled="blocked || !applied"
            :loading="exporting"
            @click="exportExcel"
            >导出</a-button
          >
          <CompanyTools
            ref="company"
            :module="meta.resource"
            :columns="columns"
            :rows="rows"
            :targets="list.targets"
            :unsaved="editing || busy"
            inline-values
            @changed="refresh"
          />
        </div>
        <div class="table-setting-block">
          <TableOperator
            :key="columnKey"
            :table-id="meta.tableId"
            :model-value="columns"
            :refresh="refresh"
            @update:model-value="setColumns"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>
      <a-alert v-if="failed" message="加载失败，请刷新重试" type="error" show-icon />
      <RecordTable
        v-else
        v-bind="list.table"
        row-key="id"
        :query="query"
        :columns="personalListColumns"
        :data-source="rows"
        :loading="loading"
        :pagination="false"
        size="small"
        bordered
        :scroll="{ x: 'max-content' }"
        @query-change="search"
      >
        <template #bodyCell="{ column, text, record }">
          <a v-if="column.dataIndex === 'number' && text" @click.stop="list.open(record)" @dblclick.stop>{{ text }}</a>
          <template v-else-if="column.dataIndex === 'sourceType'">{{ sourceLabel(text) }}</template>
          <a-tag v-else-if="column.dataIndex === 'status' && states[text]" :color="colors[text]">{{ states[text] }}</a-tag>
          <span v-else-if="numeric.has(column.dataIndex)" class="decimal">{{ displayDecimal(text) }}</span>
          <template v-else-if="auditKeys.includes(column.dataIndex)">{{
            column.dataIndex.endsWith('Time') ? auditText(text) : text || '—'
          }}</template>
          <template v-else-if="baseKeys.has(column.dataIndex)">{{ text || '—' }}</template>
        </template>
      </RecordTable>
      <div class="query-table-page">
        <div class="record-count">
          <span>已选 {{ list.selected.length }} 条</span>
          <span v-if="statusSummary && !loading" class="status-summary">本页 · {{ statusSummary }}</span>
        </div>
        <a-pagination
          :current="query.pageNum"
          :page-size="query.pageSize"
          :total="total"
          :disabled="loading || busy"
          show-less-items
          show-size-changer
          show-quick-jumper
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          @change="page"
        />
      </div>
    </a-card>
    <NoticeForm :kind="kind" ref="editor" :navigation="list.navigation" @reload-list="list.refreshAfterSave(refresh, $event)" />
    <ExcelImport
      v-if="canImport"
      :key="epoch"
      ref="importRef"
      :title="meta.title + '导入'"
      :guidance="importHint"
      :columns="importColumns"
      :api="api.importer"
      @success="search"
    >
      <template #editor="{ value, disabled, update }">
        <a-textarea :value="value" :disabled="disabled" :auto-size="{ minRows: 2, maxRows: 6 }" @update:value="update" />
      </template>
    </ExcelImport>
    <a-modal v-model:open="historyOpen" title="变更记录" :footer="null">
      <a-list :data-source="events" :pagination="{ pageSize: PAGE_SIZE, showSizeChanger: false }" size="small">
        <template #renderItem="{ item }"
          ><a-list-item
            ><strong>{{ item.operation }}</strong
            ><span class="event-time">{{ auditText(item.occurTime) }}</span></a-list-item
          ></template
        >
      </a-list>
    </a-modal>
  </section>
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { useProductionReferences } from '/@/components/business/mps/reference-columns';
  import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue';
  import { DownOutlined, UpOutlined, SearchOutlined, ReloadOutlined, PlusOutlined } from '@ant-design/icons-vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useRecordList, runRecordBatch } from '/@/components/framework/record-list';
  import { useUsageLink } from '/@/components/business/product/usage-link';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import FieldFilters from '/@/components/business/design/field-filters.vue';
  import FilterSettings from '/@/components/business/design/filter-settings.vue';
  import FilterPins from '/@/components/business/design/filter-pins.vue';
  import { provideDesign } from '/@/components/business/design/page-design';

  import { noticeApi } from '/@/api/business/notice/notice-api';
  import type { NoticeImport, Notice, Query, Action, Kind, Source } from '/@/api/business/notice/notice-model';
  import {
    actions,
    operations as allOperations,
    issueActions,
    colors,
    fromStatus,
    states,
    numeric,
    labelKey,
    titles,
    auditKeys,
    auditText,
    useAccess,
    independent,
    sources,
    effects,
  } from './access';
  import NoticeForm from './form.vue';
  import { useMpsNotice } from './from-mps';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import ExcelImport from '/@/components/support/excel-import/ExcelImport.vue';
  import type { ExcelImportColumn } from '/@/components/support/excel-import/types';

  import { errorReporter } from '/@/lib/error-reporter';

  const user = useUserStore();
  const { kind } = defineProps<{ kind: Kind }>();
  const api = noticeApi(kind);
  const { meta, can, view, missing, allowed, authorized, availableSources } = useAccess(kind);
  const sourceLabel = (v: Source) => sources[v] || '—';
  const warehouseParams = { kind, field: 'warehouseId' as const };
  const sourceParams = computed(() => ({ kind, field: 'sourceId' as const, sourceType: query.sourceType }));
  function sourceChanged() {
    query.sourceId = undefined;
    search();
  }
  const canCreate = computed(() => can('add'));
  const { searchable, activeCount, filters, schema } = provideDesign(meta.resource, true);
  const expanded = ref(false);
  const epoch = ref(0);
  const statuses = Object.keys(states);
  const query = reactive<Query>({ pageNum: 1, pageSize: PAGE_SIZE, status: '' });
  const dates = ref<[string, string] | null>();
  function dateChange(_: unknown, values?: (string | null)[] | null) {
    dates.value = values?.[0] && values[1] ? [values[0], values[1]] : null;
    search();
  }
  const baseFilters = computed(() => {
    const values: Record<string, string> = {};
    if (view('date') && dates.value) [values.startDate, values.endDate] = dates.value;
    if (view('status') && query.status) values.status = query.status;
    if (view('number') && query.keyword) values.keyword = query.keyword;
    if (view('sourceType') && query.sourceType && availableSources().includes(query.sourceType)) values.sourceType = query.sourceType;

    return values;
  });
  function applyDefaults(base: Record<string, string>) {
    query.status = view('status') && statuses.includes(base.status) ? base.status : '';
    query.keyword = view('number') ? base.keyword || '' : '';
    dates.value = view('date') && base.startDate && base.endDate ? [base.startDate, base.endDate] : null;
    Object.assign(query, {
      sourceType: view('sourceType') && availableSources().includes(base.sourceType as Source) ? base.sourceType : undefined,
      sourceId: undefined,
      warehouseId: undefined,

      headerFilters: undefined,
      headerSort: undefined,
    });
    search();
  }
  function reset() {
    filters.value = {};
    query.extensionFilter = undefined;
    expanded.value = false;
    applyDefaults({});
  }

  const rows = ref<Notice[]>([]),
    total = ref(0),
    loading = ref(false),
    failed = ref(false),
    busy = ref(false);
  const company = ref<InstanceType<typeof CompanyTools>>();
  const editor = ref<InstanceType<typeof NoticeForm>>();
  const editing = computed(() => !!editor.value?.visible);
  const blocked = computed(() => !!(busy.value || loading.value || editor.value?.busy || !can('query')));
  const list = useRecordList<Notice>(() => rows.value, {
    disabled: () => blocked.value,
    open: (row) => (company.value ? company.value.detail(row.id, () => editor.value?.showModal(row.id)) : editor.value?.showModal(row.id)),
    isOpen: () => !!editor.value?.visible,
    beforeLeave: () => leave(),
  });
  useUsageLink(
    meta.resource,
    () => loading.value,
    async (id) => {
      if (blocked.value || editing.value || !editor.value) return false;
      list.clear();
      list.locate(id);
      await editor.value.showModal(id);
    }
  );
  const statusSummary = computed(() =>
    view('status')
      ? statuses
          .flatMap((status) => {
            const count = rows.value.filter((r) => r.status === status).length;
            return count ? [states[status] + ' ' + count] : [];
          })
          .join('　')
      : ''
  );
  useMpsNotice(
    kind,
    () => can('query') && !loading.value && !!editor.value,
    async (from) => {
      if (blocked.value || editing.value || !editor.value || !canCreate.value) return false;
      list.clear();
      list.locate(undefined);
      await editor.value.showModal(undefined, false, false, from);
      return true;
    }
  );
  async function leave() {
    return !editor.value?.visible || !!(await editor.value.requestClose());
  }
  async function create(row?: Notice) {
    const session = captureSession();
    if (blocked.value || !canCreate.value || !(await leave()) || !isCurrentSession(session) || !canCreate.value) return;
    await editor.value?.showModal(row?.id, !!row);
  }

  const operations = computed(() => allOperations.filter((op) => !issueActions.includes(op) && authorized(op)));
  function canExecute(op: Action) {
    return (
      !blocked.value &&
      !editing.value &&
      (!['allocate', 'autoAllot'].includes(op) || !!list.single) &&
      list.targets.length > 0 &&
      list.targets.every((row) => allowed(row, op))
    );
  }
  function hint(op: Action) {
    if (editing.value) return '请先关闭详情';
    if (op === 'allocate' && !list.single) return '请单选一张已审核通知';
    if (op === 'autoAllot' && !canExecute(op)) return '请单选生产订单来源的领料通知草稿，并检查仓库和调拨权限';
    if (!canExecute(op)) return '请选择' + fromStatus[op].map((state) => states[state]).join('或') + '通知，并检查来源和目标权限';
    if (op === 'transfer' && list.targets.some(row => independent(row.sourceType))) {
      return '库存物料和款号 BOM 通知按配库行生成其他出库草稿，须在其他出库单独立审核、过账。';
    }
    return effects[op];
  }
  async function execute(op: Action) {
    if (!canExecute(op)) return;
    if (op === 'allocate') return editor.value?.showModal(list.single!.id, false, true);
    const token = generation;
    const session = captureSession();
    await runRecordBatch({
      action: op === 'transfer' && list.targets.every(row => independent(row.sourceType))
        ? '转其他出库' : actions[op],
      rows: list.targets,
      busy,
      label: (row) =>
        [
          view('number') && row.number,
          view('sourceId') && row.sourceIdLabel,
          view('warehouseId') && row.warehouseIdLabel,
          view('totalQuantity') && row.totalQuantity != null && displayDecimal(row.totalQuantity),
        ]
          .filter(Boolean)
          .join(' · ') || meta.title,
      execute: (row) => {
        if (generation !== token || !isCurrentSession(session) || !allowed(row, op)) throw new Error('列表或权限已变化');
        return api.transition(op, row);
      },
      refresh,
    });
  }

  const order = ['number', 'status', 'date', 'sourceType', 'sourceId', 'mpsId', 'warehouseId', 'dueDate', 'totalQuantity', 'remark', ...auditKeys];
  const widths: Record<string, number> = { number: 220, status: 108, date: 132, dueDate: 132, remark: 220 };
  const baseColumns = computed(() =>
    order
      .filter((key) => view(key))
      .map((key) => ({
        title: titles[key],
        dataIndex: labelKey(key),
        width: widths[key] ?? (key.endsWith('Id') ? 216 : key.endsWith('Time') ? 178 : 168),
        align: numeric.has(key) ? 'right' : 'left',
        ellipsis: true,
        headerQuery: true,
      }))
  );
  const baseKeys = computed(() => new Set(baseColumns.value.map((column) => column.dataIndex)));
  const columnKey = computed(() => Array.from(baseKeys.value).join(','));
  const columns = ref([...baseColumns.value]);
  function setColumns(next: typeof columns.value) {
    columns.value = permittedColumns(next, (column) => baseKeys.value.has(column.dataIndex));
  }

  const importRef = ref<{ open(): void }>();
  const canHistory = computed(() => can('history') && view('status'));
  const historyOpen = ref(false),
    historyLoading = ref(false);
  const events = ref<{ occurTime: string; operation: string }[]>([]);
  async function history() {
    const id = list.single?.id;
    if (!id || blocked.value || historyLoading.value || !canHistory.value) return;
    const session = captureSession(),
      token = generation;
    historyLoading.value = true;
    try {
      const { data } = await api.history(id);
      if (token !== generation || !isCurrentSession(session) || list.single?.id !== id || !canHistory.value) return;
      events.value = data;
      historyOpen.value = true;
    } catch {
      // 统一请求层展示失败原因，不复用上次的日志。
      events.value = [];
    } finally {
      historyLoading.value = false;
    }
  }

  const importColumns = ref<ExcelImportColumn<NoticeImport>[]>([]);
  const importHint = '同一分组号生成一张草稿。首行填写单头，日期为 YYYY-MM-DD，来源明细填写完整显示名称。数量最多 8 位小数。导入成功后请审核、配库。';
  const opening = ref(false),
    exporting = ref(false);
  const canImport = computed(() => can('import') && can('add') && !missing().length);
  async function openImport() {
    if (!canImport.value || blocked.value || editing.value || opening.value) return;
    const session = captureSession(),
      token = epoch.value;
    opening.value = true;
    try {
      const { data } = await api.columns();
      if (token !== epoch.value || !isCurrentSession(session) || !canImport.value) return;
      importColumns.value = data.map((col) =>
        ['extensions', 'rowExtensions', 'lineRemark', 'remark'].includes(col.field) ? { ...col, editor: 'slot', width: 280 } : col
      );
      await nextTick();
      if (token === epoch.value && isCurrentSession(session) && canImport.value && !blocked.value && !editing.value) importRef.value?.open();
    } catch {
      errorReporter.captureError(new Error('领料通知导入列读取失败'));
    } finally {
      opening.value = false;
    }
  }
  async function exportExcel() {
    if (!applied.value || blocked.value || exporting.value || !can('export')) return;
    exporting.value = true;
    try {
      await api.exportExcel({ ...applied.value, pageNum: 1, pageSize: query.pageSize });
    } catch {
      errorReporter.captureError(new Error('领料通知导出失败'));
    } finally {
      exporting.value = false;
    }
  }
  // 翻页和导出始终使用已执行的条件，不提交尚未查询的输入。
  function conditions() {
    // 只提交当前身份可见的展示列。复制表头条件，翻页和导出均沿用已执行的快照。
    const allowed = new Set(order.filter(view).map(labelKey));
    const filters = query.headerFilters?.filter(item => allowed.has(item.field)).map(item => ({ ...item }));
    return {
      headerFilters: filters?.length ? filters : undefined,
      headerSort: query.headerSort && allowed.has(query.headerSort.field) ? { ...query.headerSort } : undefined,
      status: view('status') ? query.status || undefined : undefined,
      keyword: view('number') ? query.keyword || undefined : undefined,
      startDate: view('date') ? dates.value?.[0] : undefined,
      endDate: view('date') ? dates.value?.[1] : undefined,
      warehouseId: view('warehouseId') ? query.warehouseId : undefined,
      sourceType: view('sourceType') ? query.sourceType : undefined,
      sourceId: view('sourceId') && query.sourceType ? query.sourceId : undefined,
      extensionFilter: query.extensionFilter,
    };
  }
  let generation = 0;
  const applied = ref<ReturnType<typeof conditions>>();
  function search() {
    query.pageNum = 1;
    list.clear();
    list.locate(undefined);
    void load(conditions());
  }
  function refresh() {
    return load(applied.value ?? conditions());
  }
  function page(num: number, size: number) {
    query.pageNum = query.pageSize === size ? num : 1;
    query.pageSize = size;
    list.clear();
    list.locate(undefined);
    void refresh();
  }
  async function load(params: ReturnType<typeof conditions>) {
    historyOpen.value = false;
    events.value = [];
    const token = ++generation,
      session = captureSession();
    if (!can('query')) {
      loading.value = false;
      return;
    }
    loading.value = true;
    failed.value = false;
    try {
      const { data } = await api.page({ ...params, pageNum: query.pageNum, pageSize: query.pageSize });
      if (generation !== token || !isCurrentSession(session) || !can('query')) return;
      total.value = Number(data.total);
      const lastPage = Math.max(1, Math.ceil(total.value / query.pageSize));
      if (query.pageNum > lastPage) {
        query.pageNum = lastPage;
        await load(params);
        return;
      }
      rows.value = data.list;
      applied.value = params;
    } catch {
      if (generation !== token || !isCurrentSession(session)) return;
      rows.value = [];
      total.value = 0;
      applied.value = undefined;
      failed.value = true;
    } finally {
      if (generation === token) loading.value = false;
    }
  }
  watch(
    [() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, () => can('query'), columnKey],
    () => {
      epoch.value++;
      columns.value = [...baseColumns.value];
      applied.value = undefined;
      rows.value = [];
      total.value = 0;
      reset();
    },
    { immediate: true }
  );
  watch(
    () => schema.value?.revision,
    (current, previous) => {
      if (previous != null && previous !== current) search();
    }
  );
  onBeforeUnmount(() => {
    generation++;
    epoch.value++;
  });

  const displayedColumns = computed(() => company.value?.arranged ?? columns.value);
  const { columns: personalListColumns, visible: includesColumn, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => company.value, () => recordColumns.value
  );
  const referenceColumns = useProductionReferences(() => rows.value, [
    {
      source: 'materialPlan', label: '生产订单', slot: 'planSource',
      enabled: () => view('sourceId') && availableSources().includes('plan') && rows.value.some(row => row.sourceType === 'plan') && includesColumn('sourceIdLabel'), id: row => row.sourceType === 'plan' ? row.sourceId : undefined,
    },
    {
      source: 'cooperationProcess', label: '外协加工', slot: 'processSource',
      enabled: () => view('sourceId') && availableSources().includes('process') && rows.value.some(row => row.sourceType === 'process') && includesColumn('sourceIdLabel'), id: row => row.sourceType === 'process' ? row.sourceId : undefined,
    },
    {
      source: 'cooperationMaterial', label: '外发物料', slot: 'materialSource',
      enabled: () => view('sourceId') && availableSources().includes('material') && rows.value.some(row => row.sourceType === 'material') && includesColumn('sourceIdLabel'), id: row => row.sourceType === 'material' ? row.sourceId : undefined,
    },
    {
      source: 'productItem', label: '来源款号', slot: 'styleSource',
      enabled: () => view('sourceId') && availableSources().includes('style') &&
        rows.value.some(row => row.sourceType === 'style') && includesColumn('sourceIdLabel'),
      id: row => row.sourceType === 'style' ? row.sourceId : undefined,
    },
    {
      source: 'mpsOrder', label: '制单', slot: 'mpsId',
      enabled: () => view('mpsId') && includesColumn('mpsIdLabel'), id: row => row.mpsId,
    },
    {
      source: 'basicWarehouse', label: '发料仓', slot: 'warehouseId',
      enabled: () => view('warehouseId') && includesColumn('warehouseIdLabel'), id: row => row.warehouseId,
    },
  ]);
  const recordColumns = computed(() => [...displayedColumns.value, ...referenceColumns.value]);
</script>
<style scoped>
  .notice-list {
    min-width: 0;
    container-type: inline-size;
  }
  .reference {
    width: 170px;
    max-width: 100%;
  }
  .query-form-item :deep(.ant-picker-range) {
    width: 258px;
    max-width: 100%;
    min-width: 0;
  }
  .query-form-item :deep(.ant-radio-group) {
    display: flex;
    flex-wrap: wrap;
    row-gap: 6px;
  }
  .decimal,
  .status-summary {
    font-variant-numeric: tabular-nums;
  }
  .status-summary {
    color: var(--di-secondary);
  }
  .record-count {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px 16px;
  }
  .status-summary {
    padding-inline-start: 16px;
    border-inline-start: 1px solid var(--di-line);
  }
  @container (max-width: 1024px) {
    .status-summary {
      display: none;
    }
  }
  @container (max-width: 540px) {
    .query-form-item :deep(.ant-radio-button-wrapper) {
      padding-inline: 8px;
    }
  }
</style>
