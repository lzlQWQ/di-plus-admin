<template>
  <section v-if="can('query')" class="inspection-list">
    <a-form class="query-form" :model="query" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="view('status')" class="query-form-item">
          <a-radio-group v-model:value="query.status" aria-label="单据状态" button-style="solid" @change="search">
            <a-radio-button value="">全部</a-radio-button>
            <a-radio-button v-for="status in statuses" :key="status" :value="status">{{ states[status] }}</a-radio-button>
          </a-radio-group>
        </a-form-item>
        <a-form-item v-if="view('number')" class="query-form-item">
          <a-input v-model:value.trim="query.keyword" placeholder="搜索质检单号" aria-label="单据编号" allow-clear :maxlength="64" />
        </a-form-item>
        <a-form-item v-if="view('projectId') && view('dispatchId')" class="query-form-item" label="来源">
          <a-radio-group v-model:value="origin" @change="search">
            <a-radio-button value="">全部</a-radio-button>
            <a-radio-button value="dispatch">派工</a-radio-button>
            <a-radio-button value="project">项目用料</a-radio-button>
          </a-radio-group>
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
          <a-button v-if="canAdd(false)" type="primary" :disabled="blocked" data-design-button="新建" @click="editor?.showModal()"
            ><PlusOutlined />扫码建单</a-button
          >
          <a-button
            v-if="canAdd(true)"
            :disabled="blocked"
            data-design-button="项目送检"
            @click="editor?.showModal(undefined, 'project')"
            >项目送检</a-button
          >
          <a-button :disabled="blocked || !list.single" @click="list.open(list.single)">详情</a-button>
          <a-button
            v-for="op in available"
            :key="op"
            :disabled="blocked || editing || !canAct(list.single, op)"
            :danger="op === 'void'"
            @click="execute(op)"
            >{{ actions[op] }}</a-button
          >
          <a-button v-if="canSummarize" :loading="summaryBusy && !summaryOpen" :disabled="blocked || !applied || applied.project === true" @click="openSummary()"
            >制单汇总</a-button
          >
          <a-button v-if="canHistory" :disabled="blocked || !list.single" :loading="historyLoading" @click="history">变更记录</a-button>
          <a-button
            v-if="can('export')"
            v-privilege="meta.permission + 'export'"
            :disabled="blocked || !applied"
            :loading="exporting"
            @click="exportExcel()"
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
        empty-hint="车间质检任务来自已下线派工或已归档项目的用料明细。"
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
          <a-tag v-else-if="column.dataIndex === 'status' && text">{{ states[text] }}</a-tag>
          <span v-else-if="quantities.has(column.dataIndex)" class="decimal">{{ displayDecimal(text) }}</span>
          <template v-else-if="baseKeys.has(column.dataIndex)">{{ text || '—' }}</template>
        </template>
      </RecordTable>
      <div class="query-table-page">
        <div class="record-count">
          <span>已选 {{ list.selected.length }} 条</span>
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

    <a-modal :open="summaryOpen" title="车间质检汇总" width="min(1220px, 96vw)" centered :footer="null" @cancel="closeSummary"
      :body-style="{ maxHeight: 'calc(90dvh - 82px)', overflow: 'auto' }">
      <RecordTable
        @column-visibility="rowAnchors.changed"
        v-if="summaryOpen"
        :key="level"
        :table-id="TABLE_ID_CONST.BUSINESS.QUALITY_WORKSHOP_SUMMARY"
        :custom-row="summaryList.customRow"
        :record-view="summaryList.table.recordView"
        :columns="summaryDisplayColumns"
        :data-source="totals"
        :loading="summaryBusy"
        :row-key="summaryKey"
        size="small"
        bordered
        :scroll="{ x: 'max-content', y: 'clamp(110px, 90dvh - 240px, 410px)' }"
        :pagination="false"
      >
        <template #action>
          <a-button :disabled="summaryBusy || !drill.mpsId" @click="openSummary()">制单</a-button>
          <a-button v-if="drill.mpsId" :disabled="summaryBusy || drill.itemCode == null" @click="openSummary({ mpsId: drill.mpsId })">款色</a-button>
          <span v-if="drill.itemCode != null">尺码</span>
          <a-button v-if="canDrill" type="primary" :disabled="summaryBusy || !drillable(summaryList.current)" @click="summaryList.open()">
            {{ level === 1 ? '查看款色' : '查看尺码' }}
          </a-button>
          <a-button v-if="can('export')" v-privilege="meta.permission + 'export'" :disabled="summaryBusy" :loading="exporting"
            @click="exportExcel(true)">导出当前层</a-button>
        </template>
        <template #bodyCell="{ column, text, record }">
          <a v-if="column.dataIndex === 'mpsNo' && text && drillable(record)" @click.stop="summaryList.open(record)" @dblclick.stop>{{ text }}</a>
          <span v-else-if="quantities.has(column.dataIndex)">{{ displayDecimal(text) }}</span>
          <span v-else>{{ text || '—' }}</span>
        </template>
      </RecordTable>
    </a-modal>
    <InspectionForm ref="editor" :navigation="list.navigation" @reload-list="list.refreshAfterSave(refresh, $event)" />
    <a-modal v-model:open="historyOpen" title="变更记录" :footer="null">
      <a-list class="history-events" :data-source="events" :pagination="{ pageSize: PAGE_SIZE, showSizeChanger: false }" size="small">
        <template #renderItem="{ item }">
          <a-list-item>
            <strong>{{ item.operation }}</strong>
            <span class="event-time">{{ item.occurTime }}</span>
          </a-list-item>
        </template>
      </a-list>
    </a-modal>
  </section>
</template>
<script setup lang="ts">
  import { useReferenceAnchors, useReferenceTable } from '/@/components/business/design/reference-table';
  import { referenceId } from '/@/components/business/workforce/references';
  import { useProductionReferences } from '/@/components/business/mps/reference-columns';
  import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
  import { DownOutlined, UpOutlined, SearchOutlined, ReloadOutlined, PlusOutlined } from '@ant-design/icons-vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useRecordList, runRecordBatch } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import FieldFilters from '/@/components/business/design/field-filters.vue';
  import FilterSettings from '/@/components/business/design/filter-settings.vue';
  import FilterPins from '/@/components/business/design/filter-pins.vue';
  import { provideDesign } from '/@/components/business/design/page-design';

  import { message } from 'ant-design-vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { workshopApi as api } from '/@/api/business/quality/workshop/workshop-api';
  import type { Workshop, Query, Action, Summary } from '/@/api/business/quality/workshop/workshop-model';
  import {
    resource,
    permission,
    headers,
    states as statusLabels,
    titles,
    actions,
    operations,
    quantities,
    useWorkshop,
  } from '/@/constants/business/quality/workshop/workshop-const';
  import InspectionForm from './form.vue';

  const user = useUserStore();
  const meta = { resource, permission, tableId: TABLE_ID_CONST.BUSINESS.QUALITY_WORKSHOP } as const;
  const states: Record<string, string> = statusLabels;
  const { can, view, canAdd, canAct, accessKey } = useWorkshop();
  const { searchable, activeCount, filters, schema } = provideDesign(resource, true);
  const expanded = ref(false);
  const statuses = Object.keys(states);
  const origin = ref('');
  const query = reactive<Query>({ pageNum: 1, pageSize: PAGE_SIZE, status: '' });
  const baseFilters = computed(() => {
    const values: Record<string, string> = {};

    if (view('status') && query.status) values.status = query.status;
    if (view('number') && query.keyword) values.keyword = query.keyword;
    if (view('projectId') && view('dispatchId') && origin.value) values.origin = origin.value;

    return values;
  });
  function applyDefaults(base: Record<string, string>) {
    query.status = view('status') && statuses.includes(base.status) ? base.status : '';
    query.keyword = view('number') ? base.keyword || '' : '';
    origin.value = view('projectId') && view('dispatchId') && ['dispatch', 'project'].includes(base.origin) ? base.origin : '';

    Object.assign(query, {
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

  const rows = ref<Workshop[]>([]),
    total = ref(0),
    loading = ref(false),
    failed = ref(false),
    busy = ref(false);
  const company = ref<InstanceType<typeof CompanyTools>>();
  const editor = ref<InstanceType<typeof InspectionForm>>();
  const editing = computed(() => !!editor.value?.visible);
  const blocked = computed(() => !!(busy.value || loading.value || editor.value?.busy || !can('query')));
  const list = useRecordList<Workshop>(() => rows.value, {
    disabled: () => blocked.value,
    open: (row) => (company.value ? company.value.detail(row.id, () => editor.value?.showModal(row.id)) : editor.value?.showModal(row.id)),
    isOpen: () => !!editor.value?.visible,
    beforeLeave: () => leave(),
  });

  async function leave() {
    return !editor.value?.visible || !!(await editor.value.requestClose());
  }
  const available = computed(() => operations.filter((op) => can(op) && view('status')));
  async function execute(op: Action) {
    const row = list.single;
    if (!row || blocked.value || editing.value || !can(op) || !canAct(row, op)) return;
    if (op === 'confirm' || op === 'result') {
      await editor.value?.showModal(row.id, op);
      return;
    }
    const token = generation,
      session = captureSession();
    await runRecordBatch({
      action: actions[op],
      rows: [row],
      busy,
      label: (r) => r.number || '车间质检任务',
      execute: (r) => {
        if (token !== generation || !isCurrentSession(session) || !can(op) || !canAct(r, op)) throw new Error('权限或记录状态已变化');
        return api.transition(op, { id: r.id, version: r.version });
      },
      refresh,
    });
  }
  const order = [
    'number',
    'status',
    'dispatchNo',
    'projectNumber',
    'materialName',
    'inspectorName',
    'processName',
    'mpsNo',
    'itemCode',
    'color',
    'sizeName',
    'inspectionQty',
    'badQty',
    'acceptedQty',
    'repairedQty',
    'defect',
    'remark',
    'createTime',
    'updateTime',
  ];
  const widths: Record<string, number> = {
    number: 212,
    status: 108,
    remark: 220,
    mpsNo: 206,
  };
  const baseColumns = computed(() =>
    order
      .filter((key) => view(key))
      .map((key) => ({
        title: titles[key],
        dataIndex: key,
        width: widths[key] ?? (key.endsWith('Id') ? 216 : key.endsWith('Time') ? 178 : 168),
        align: quantities.has(key) ? 'right' : 'left',
        ellipsis: true,
        headerQuery: headers.has(key) ? true : 'resize',
      }))
  );
  const baseKeys = computed(() => new Set(baseColumns.value.map((column) => column.dataIndex)));
  const columnKey = computed(() => Array.from(baseKeys.value).join(','));
  const columns = ref([...baseColumns.value]);
  function setColumns(next: typeof columns.value) {
    columns.value = permittedColumns(next, (column) => baseKeys.value.has(column.dataIndex));
  }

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
      if (token === generation && isCurrentSession(session)) events.value = [];
    } finally {
      if (token === generation) historyLoading.value = false;
    }
  }

  const exporting = ref(false);

  const summaryOpen = ref(false),
    summaryBusy = ref(false),
    totals = ref<Summary[]>([]);
  type Drill = Pick<Query, 'mpsId' | 'itemCode' | 'color'>;
  const drill = ref<Drill>({});
  const level = computed(() => (drill.value.itemCode != null ? 3 : drill.value.mpsId ? 2 : 1));
  const canSummarize = computed(() => can('query') && can('summary') && ['dispatchId', 'status', 'mpsId', 'mpsNo', ...quantities].every(view));
  const canSeeScope = (scope: Drill) => canSummarize.value && (!scope.mpsId || (view('itemCode') && view('color')))
    && (scope.itemCode == null || view('sizeName'));
  const canDrill = computed(() => level.value < 3 && canSeeScope(drill.value) && (level.value === 1 ? view('itemCode') && view('color') : view('sizeName')));
  const summaryList = useRecordList<Summary>(() => totals.value, {
    key: summaryKey,
    disabled: () => !summaryOpen.value || summaryBusy.value || !canDrill.value,
    open: drillDown,
  });
  const summaryColumns = computed(() =>
    ['mpsNo', ...(level.value >= 2 ? ['itemCode', 'color'] : []), ...(level.value === 3 ? ['sizeName'] : []), ...quantities]
      .filter(view)
      .map((key) => ({
        dataIndex: key,
        title: titles[key],
        width: key === 'mpsNo' ? 210 : 130,
        align: quantities.has(key) ? 'right' : 'left',
      }))
  );
  function summaryKey(row: Summary) {
    return JSON.stringify([row.mpsId, row.itemCode, row.color, row.sizeName]);
  }
  function drillable(row?: Summary) {
    return canDrill.value && !!row && !!referenceId(row.mpsId) && (level.value === 1 || (row.itemCode != null && row.color != null));
  }
  function drillDown(row: Summary) {
    if (!drillable(row) || !totals.value.includes(row)) return;
    return openSummary(level.value === 1 ? { mpsId: row.mpsId } : { mpsId: row.mpsId, itemCode: row.itemCode, color: row.color });
  }
  function groupParams(scope: Drill) {
    return { ...applied.value, ...scope, status: 'RESULT', pageNum: 1, pageSize: query.pageSize, grouped: true };
  }
  let summaryRequest = 0;
  function closeSummary() {
    summaryRequest++;
    summaryList.locate(undefined);
    summaryOpen.value = summaryBusy.value = false;
    totals.value = [];
    drill.value = {};
  }
  async function openSummary(scope: Drill = {}) {
    if (!canSeeScope(scope) || !applied.value || applied.value.project === true || summaryBusy.value) return;
    const token = ++summaryRequest,
      session = captureSession();
    summaryBusy.value = true;
    try {
      const { data } = await api.summary(groupParams(scope));
      if (token !== summaryRequest || !isCurrentSession(session) || !canSeeScope(scope)) return;
      if (!Array.isArray(data) || data.some((row) => !referenceId(row?.mpsId) ||
        (scope.mpsId && row.mpsId !== scope.mpsId) ||
        (scope.itemCode != null && (row.itemCode !== scope.itemCode || row.color !== scope.color)))) {
        throw new Error('汇总与当前制单或款色不一致');
      }
      summaryList.locate(undefined);
      totals.value = data;
      drill.value = scope;
      summaryOpen.value = true;
    } catch {
      if (token === summaryRequest && isCurrentSession(session)) message.warning('汇总未完成，请检查筛选与字段权限');
    } finally {
      if (token === summaryRequest) summaryBusy.value = false;
    }
  }
  async function exportExcel(grouped = false) {
    if (!can('query') || !applied.value || !can('export') || exporting.value) return;
    if (grouped && (!summaryOpen.value || summaryBusy.value || !canSeeScope(drill.value))) return;
    exporting.value = true;
    try {
      await api.exportExcel(grouped ? groupParams(drill.value) : { ...applied.value, pageNum: 1, pageSize: query.pageSize });
    } catch {
      errorReporter.captureError(new Error('车间质检导出失败'));
    } finally {
      exporting.value = false;
    }
  }
  function conditions() {
    const permitted = (key: string) => headers.has(key) && view(key);
    return {
      keyword: view('number') ? query.keyword : undefined,
      project: origin.value && view('projectId') && view('dispatchId') ? origin.value === 'project' : undefined,
      status: view('status') ? query.status : undefined,
      extensionFilter: query.extensionFilter,
      headerFilters: query.headerFilters?.filter((f) => permitted(f.field)).map((f) => ({ ...f })),
      headerSort: query.headerSort && permitted(query.headerSort.field) ? { ...query.headerSort } : undefined,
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
    historyOpen.value = historyLoading.value = false;
    events.value = [];
    const token = ++generation,
      session = captureSession();

    closeSummary();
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
  const accessRevision = ref(0);
  watch(
    [() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, accessKey, columnKey],
    () => {
      generation++;
      columns.value = [...baseColumns.value];
      applied.value = undefined;
      rows.value = [];
      total.value = 0;
      historyOpen.value = historyLoading.value = false;
      events.value = [];
      closeSummary();
      accessRevision.value++;
    },
    { flush: 'sync' }
  );
  watch(accessRevision, reset, { immediate: true });
  watch(
    () => schema.value?.revision,
    (current, previous) => {
      if (previous != null && previous !== current) search();
    }
  );
  onBeforeUnmount(() => {
    generation++;
    summaryRequest++;
  });

  const displayedColumns = computed(() => company.value?.arranged ?? columns.value);
  const { columns: personalListColumns, visible: includesColumn, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => company.value, () => recordColumns.value
  );
  const referenceColumns = useProductionReferences(() => rows.value, [
    {
      source: 'dispatchJob', label: '派工单', slot: 'dispatchId',
      enabled: () => view('dispatchId') && includesColumn('dispatchNo'), id: row => row.dispatchId,
    },
    {
      source: 'mpsOrder', label: '制单', slot: 'mpsId',
      enabled: () => view('mpsId') && includesColumn('mpsNo'), id: row => row.mpsId,
    },
    {
      source: 'bidProject', label: '中标项目', slot: 'projectId',
      enabled: () => view('projectId') && includesColumn('projectNumber'), id: row => row.projectId,
    },
  ]);
  const recordColumns = computed(() => [...displayedColumns.value, ...referenceColumns.value]);

  const rowAnchors = useReferenceAnchors();
  const summaryReferences = useProductionReferences(() => totals.value, [
    {
      source: 'mpsOrder', label: '制单', slot: 'mpsId',
      enabled: () => summaryOpen.value && canSummarize.value && rowAnchors.visible('mpsNo'), id: row => row.mpsId,
    },
  ]);
  const summaryDisplayColumns = computed(() => [...(summaryColumns.value), ...summaryReferences.value]);
</script>
<style scoped>
  .inspection-list {
    min-width: 0;
  }
  .decimal {
    font-variant-numeric: tabular-nums;
  }
  .query-form-item :deep(.ant-radio-group) {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 0;
  }
</style>
