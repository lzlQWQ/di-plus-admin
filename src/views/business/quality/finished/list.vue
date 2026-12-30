<template>
  <a-alert v-if="can('query') && !sourceVisible()" type="warning" show-icon message="请核对生产制单或样品订单及其配码的查看权限" />
  <section v-else-if="can('query')" class="inspection-list">
    <a-form class="query-form" :model="query" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="view('status')" class="query-form-item">
          <a-radio-group v-model:value="query.status" aria-label="单据状态" button-style="solid" @change="search">
            <a-radio-button value="">全部</a-radio-button>
            <a-radio-button v-for="status in statuses" :key="status" :value="status">{{ states[status] }}</a-radio-button>
          </a-radio-group>
        </a-form-item>
        <a-form-item v-if="view('number')" class="query-form-item">
          <a-input v-model:value.trim="query.keyword" placeholder="搜索检验单号" aria-label="单据编号" allow-clear :maxlength="100" />
        </a-form-item>
        <a-form-item v-if="view('hasPrenatal')" class="query-form-item">
          <a-select
            v-model:value="prenatalFilter"
            aria-label="产前图片"
            allow-clear
            placeholder="产前图片"
            class="prenatal-filter"
            :options="[
              { value: 'yes', label: '有产前图' },
              { value: 'no', label: '无产前图' },
            ]"
            @change="search"
          />
        </a-form-item>
        <a-form-item v-if="mpsId || sampleId || parentId" class="query-form-item">
          <a-tag color="blue" closable @close.prevent="clearSource">{{
            mpsId ? '仅当前制单' : sampleId ? '仅当前样品订单' : '仅当前原单的复检'
          }}</a-tag>
        </a-form-item>
        <a-form-item v-if="view('date')" class="query-form-item" label="送检日期">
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
          <a-button v-if="transfer() && !sampleId" type="primary" :disabled="blocked || !!parentId" data-design-button="新建" @click="create"
            ><PlusOutlined />新建</a-button
          >
          <a-button v-if="sampleTransfer() && !mpsId && !parentId" :disabled="blocked" data-design-button="样单送检" @click="createSample"
            >样单送检</a-button
          >
          <a-button :disabled="blocked || !list.single" @click="list.open(list.single)">详情</a-button>
          <a-button
            v-if="can('recheck') && view('status') && view('passed') && view('parentId')"
            :disabled="blocked || editing || !recheck(list.single)"
            @click="startRecheck"
            >复检</a-button
          >
          <a-button v-if="view('parentId')" :disabled="blocked || editing || !list.single" @click="showChildren">查看复检</a-button>
          <a-button v-for="op in operations" :key="op" :danger="op === 'void'" :disabled="!canExecute(op)" :title="hint(op)" @click="execute(op)">{{
            actions[op]
          }}</a-button>
          <a-button v-if="can('print')" :disabled="blocked || !list.single || editing" @click="printSelected">打印</a-button>
          <a-button v-if="canHistory" :disabled="blocked || !list.single" :loading="historyLoading" @click="history">变更记录</a-button>
          <a-button
            v-if="can('export')"
            v-privilege="meta.permission + 'export'"
            :disabled="blocked || !applied"
            :loading="exporting"
            @click="exportExcel()"
            >导出</a-button
          >
          <a-button v-if="canGroup()" :disabled="blocked || !applied || exporting" @click="exportExcel(true)">制单汇总导出</a-button>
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
        empty-hint="成品检验单关联生产制单或样品订单的配码明细。"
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
          <span v-else-if="column.dataIndex === 'hasPrenatal'">{{ text == null ? '—' : text ? '有' : '无' }}</span>
          <span v-else-if="column.dataIndex === 'inspectionStage'">{{ stages[text] || '—' }}</span>
          <a-tag v-else-if="column.dataIndex === 'status' && states[text]" :color="colors[text]">{{ states[text] }}</a-tag>
          <a-tag v-else-if="column.dataIndex === 'passed' && record.pendingResult" color="gold">待确认</a-tag>
          <a-tag v-else-if="column.dataIndex === 'passed' && typeof text === 'boolean'" :color="text ? 'success' : 'error'">{{
            text ? '合格' : '不合格'
          }}</a-tag>
          <span v-else-if="numeric.has(column.dataIndex)" class="decimal">{{ displayDecimal(text) }}</span>
          <template v-else-if="auditKeys.includes(column.dataIndex)">{{ auditTime(text) }}</template>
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
    <SamplePicker v-if="sampleChoosing" :sample-id="sampleId" @pick="acceptSample" @cancel="sampleChoosing = false" />
    <MpsSourcePicker
      v-if="choosing"
      mode="single"
      :mps-id="mpsId"
      :fixed-order="!!mpsId"
      :production-id="productionId"
      @pick="accept"
      @cancel="choosing = false"
    />
    <InspectionForm ref="editor" :navigation="list.navigation" @reload-list="list.refreshAfterSave(refresh, $event)" />
    <a-modal v-model:open="historyOpen" title="变更记录" :footer="null">
      <a-list class="history-events" :data-source="events" :pagination="{ pageSize: PAGE_SIZE, showSizeChanger: false }" size="small">
        <template #renderItem="{ item }">
          <a-list-item>
            <strong>{{ item.operation }}</strong>
            <span class="event-time">{{ auditTime(item.occurTime) }}</span>
          </a-list-item>
        </template>
      </a-list>
    </a-modal>
  </section>
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { useProductionReferences } from '/@/components/business/mps/reference-columns';
  import { computed, onActivated, onBeforeUnmount, reactive, ref, watch, nextTick } from 'vue';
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
  import { useUsageLink } from '/@/components/business/product/usage-link';

  import { useRoute, useRouter } from 'vue-router';
  import { message } from 'ant-design-vue';
  import type { Execution, Line } from '/@/api/business/mps/order/order-model';
  import type { Id } from '/@/types/id';
  import { finishedApi as api } from '/@/api/business/quality/finished/finished-api';
  import { path } from '/@/api/business/quality/finished/finished-model';
  import type { Inspection, Query, Action } from '/@/api/business/quality/finished/finished-model';
  import {
    actions,
    operations as allOperations,
    colors,
    fromStatus,
    states,
    stages,
    numeric,
    header,
    headerConditions,
    summaryKeys,
    titles,
    auditKeys,
    auditTime,
    useFinishedAccess,
    meta,
  } from './access';
  import SamplePicker from './sample-picker.vue';
  import { printPaper } from '/@/components/business/supply/inspection/print-inspection';
  import InspectionForm from './form.vue';
  import MpsSourcePicker from '/@/components/business/mps/source-picker.vue';
  import { errorReporter } from '/@/lib/error-reporter';

  const user = useUserStore();
  const route = useRoute(),
    router = useRouter();
  const { can, view, transfer, allowed, authorized, missing, recheck, sourceVisible, productionVisible, sampleVisible, sampleTransfer } =
    useFinishedAccess();
  const mpsId = ref<Id>(),
    sampleId = ref<Id>(),
    productionId = ref<Id>(),
    parentId = ref<Id>();
  const choosing = ref(false),
    sampleChoosing = ref(false);
  const { searchable, activeCount, filters, schema } = provideDesign(meta.resource, true);
  const expanded = ref(false);
  const prenatalFilter = ref<'yes' | 'no'>();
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

    return values;
  });
  function applyDefaults(base: Record<string, string>) {
    query.status = view('status') && statuses.includes(base.status) ? base.status : '';
    query.keyword = view('number') ? base.keyword || '' : '';
    dates.value = view('date') && base.startDate && base.endDate ? [base.startDate, base.endDate] : null;
    Object.assign(query, {
      headerFilters: undefined,
      headerSort: undefined,
    });
    search();
  }
  function reset() {
    prenatalFilter.value = undefined;
    filters.value = {};
    query.extensionFilter = undefined;
    expanded.value = false;
    applyDefaults({});
  }

  const rows = ref<Inspection[]>([]),
    total = ref(0),
    loading = ref(false),
    failed = ref(false),
    busy = ref(false);
  const company = ref<InstanceType<typeof CompanyTools>>();
  const editor = ref<InstanceType<typeof InspectionForm>>();
  const editing = computed(() => !!editor.value?.visible);
  const blocked = computed(() => !!(busy.value || choosing.value || sampleChoosing.value || loading.value || editor.value?.busy || !can('query')));
  const list = useRecordList<Inspection>(() => rows.value, {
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
  async function leave() {
    return !editor.value?.visible || !!(await editor.value.requestClose());
  }
  async function createSample() {
    const session = captureSession();
    if (blocked.value || !sampleTransfer() || !(await leave()) || !isCurrentSession(session) || !sampleTransfer()) return;
    const denied = missing('add', true);
    if (denied.length) {
      message.warning('缺少新增或查看权限 · ' + denied.map((k) => titles[k]).join('、'));
      return;
    }
    sampleChoosing.value = true;
  }
  function acceptSample(source: { sampleId: string; sampleLineId: string }) {
    if (!sampleChoosing.value || !sampleTransfer() || mpsId.value || parentId.value || (sampleId.value && source.sampleId !== sampleId.value)) return;
    sampleChoosing.value = false;
    return editor.value?.showModal(undefined, source);
  }
  async function create() {
    const session = captureSession();
    if (blocked.value || !transfer() || !(await leave()) || !isCurrentSession(session) || !transfer()) return;
    const denied = missing('add');
    if (denied.length) {
      message.warning('缺少新增或查看权限 · ' + denied.map((k) => titles[k]).join('、'));
      return;
    }
    choosing.value = true;
  }
  function accept(order: Execution, lines: Line[]) {
    if (!choosing.value || !transfer() || (mpsId.value && order.id !== mpsId.value) || lines.length !== 1 || !lines[0].id) return;
    choosing.value = false;
    return editor.value?.showModal(undefined, { mpsId: order.id, mpsLineId: lines[0].id });
  }
  function startRecheck() {
    const row = list.single;
    if (!row || blocked.value || editing.value || !recheck(row)) return;
    return editor.value?.startRecheck(row);
  }
  function clearSource() {
    if (!blocked.value && !editing.value) void router.replace({ path });
  }
  function showChildren() {
    if (!blocked.value && !editing.value && view('parentId') && list.single?.id) void router.push({ path, query: { parentId: list.single.id } });
  }
  const operations = computed(() => allOperations.filter((op) => authorized(op)));
  function canExecute(op: Action) {
    return !blocked.value && !editing.value && list.targets.length > 0 && list.targets.every((row) => allowed(row, op));
  }
  function hint(op: Action) {
    if (editing.value) return '请先关闭详情';
    if (list.targets.some((row) => row.status === fromStatus[op] && !allowed(row, op))) return '请检查来源档案及其查看权限';
    if (!canExecute(op)) return '请选择' + states[fromStatus[op]] + '单据';
  }
  async function execute(op: Action) {
    if (!canExecute(op)) return;
    const token = generation;
    const session = captureSession();
    await runRecordBatch({
      action: actions[op],
      rows: list.targets,
      busy,
      label: (row) =>
        [
          view('number') && row.number,
          view('mpsNo') && row.mpsNo,
          view('inspectionQty') && row.inspectionQty != null && displayDecimal(row.inspectionQty),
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

  const order = [
    'number',
    'status',
    'passed',
    'date',
    'inspectionStage',
    'hasPrenatal',
    'batchQty',
    'inspectionQty',
    'minorQty',
    'majorQty',
    'badQty',
    'goodQty',
    ...summaryKeys,
    'defect',
    'remark',
    ...auditKeys,
  ];
  const widths: Record<string, number> = {
    number: 212,
    status: 108,
    passed: 104,
    date: 132,
    remark: 220,
    mpsNo: 206,
    sampleNo: 206,
    parentNo: 212,
    productionNo: 200,
  };
  const baseColumns = computed(() =>
    order
      .filter((key) => view(key))
      .map((key) => ({
        title: titles[key],
        dataIndex: key,
        width: widths[key] ?? (key.endsWith('Id') ? 216 : key.endsWith('Time') ? 178 : 168),
        align: numeric.has(key) ? 'right' : 'left',
        ellipsis: true,
        headerQuery: header.has(key) ? true : 'resize',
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
      events.value = [];
    } finally {
      historyLoading.value = false;
    }
  }

  const exporting = ref(false);
  const canGroup = () =>
    can('export') && productionVisible() && view('mpsNo') && view('status') && view('parentId') && !parentId.value && !sampleId.value;
  async function printSelected() {
    const id = list.single?.id;
    if (!id || blocked.value || editing.value || !can('print')) return;
    const session = captureSession(),
      token = generation;
    busy.value = true;
    try {
      const { data } = await api.paper(id);
      if (token !== generation || !isCurrentSession(session) || list.single?.id !== id || !can('print')) return;
      const rows = Array.from({ length: data[0]?.values.length ?? 0 }, (_, i) =>
        data.flatMap((col) => {
          const value = col.values[i];
          return value == null || value === '' ? [] : [{ name: col.title, value }];
        })
      ).filter((parts) => parts.length);
      if (!rows.length) {
        message.warning('没有可打印的检验内容');
        return;
      }
      printPaper({ title: meta.title, header: rows[0], groups: rows.length > 1 ? [{ title: '其余检验项目', rows: rows.slice(1) }] : [] });
    } catch {
      if (isCurrentSession(session)) errorReporter.captureError(new Error('成品检验打印失败'));
    } finally {
      busy.value = false;
    }
  }
  async function exportExcel(groupByMps = false) {
    if (groupByMps && !canGroup()) return;
    if (!applied.value || blocked.value || exporting.value || !can('export')) return;
    exporting.value = true;
    try {
      await api.exportExcel({ ...applied.value, ...(groupByMps ? { groupByMps: true } : {}), pageNum: 1, pageSize: query.pageSize });
    } catch {
      errorReporter.captureError(new Error('成品检验导出失败'));
    } finally {
      exporting.value = false;
    }
  }
  // 翻页和导出始终使用已执行的条件，不提交尚未查询的输入。
  function conditions() {
    return {
      status: view('status') ? query.status || undefined : undefined,
      hasPrenatal: view('hasPrenatal') && prenatalFilter.value ? prenatalFilter.value === 'yes' : undefined,
      keyword: view('number') ? query.keyword || undefined : undefined,
      startDate: view('date') ? dates.value?.[0] : undefined,
      endDate: view('date') ? dates.value?.[1] : undefined,
      mpsId: mpsId.value,
      sampleId: sampleId.value,
      parentId: parentId.value,
      ...headerConditions(query, view),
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
    if (!sourceVisible() || (sampleId.value && !sampleVisible()) || (mpsId.value && !productionVisible()) || (parentId.value && !view('parentId'))) {
      rows.value = [];
      total.value = 0;
      applied.value = undefined;
      failed.value = true;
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
      await nextTick();
      if (generation === token && isCurrentSession(session) && route.path === path && mpsId.value && route.query.create === '1') {
        loading.value = false;
        void router.replace({ path, query: { mpsId: mpsId.value, productionId: productionId.value } });
        await create();
      }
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
  const routeId = (v: unknown) => (typeof v === 'string' && /^[1-9]\d{0,18}$/.test(v) ? v : undefined);
  async function syncRoute(force = false) {
    if (route.path !== path) return;
    const source = routeId(route.query.mpsId),
      sample = source ? undefined : routeId(route.query.sampleId),
      parent = routeId(route.query.parentId);
    if (!force && source === mpsId.value && sample === sampleId.value && parent === parentId.value && route.query.create !== '1') return;
    const url = route.fullPath;
    if (!force && editing.value && (!(await leave()) || route.fullPath !== url)) return;
    choosing.value = sampleChoosing.value = false;
    mpsId.value = source;
    sampleId.value = sample;
    productionId.value = source ? routeId(route.query.productionId) : undefined;
    parentId.value = parent;
    reset();
  }
  watch(
    () => route.fullPath,
    () => void syncRoute()
  );
  onActivated(() => void syncRoute());
  watch(
    [() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, () => can('query'), columnKey],
    () => {
      columns.value = [...baseColumns.value];
      applied.value = undefined;
      rows.value = [];
      total.value = 0;
      generation++;
      choosing.value = sampleChoosing.value = false;
      void syncRoute(true);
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
  });

  const displayedColumns = computed(() => company.value?.arranged ?? columns.value);
  const { columns: personalListColumns, visible: includesColumn, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => company.value, () => recordColumns.value
  );
  const referenceColumns = useProductionReferences(() => rows.value, [
    {
      source: 'sampleOrder', label: '样品订单', slot: 'sampleId',
      enabled: () => view('sampleId') && includesColumn('sampleNo'), id: row => row.sampleId,
    },
    {
      source: 'mpsOrder', label: '制单', slot: 'mpsId',
      enabled: () => view('mpsId') && includesColumn('mpsNo'), id: row => row.mpsId,
    },
    {
      source: 'productionOrder', label: '生产订单', slot: 'productionId',
      enabled: () => view('mpsId') && view('productionNo') && includesColumn('productionNo'), id: row => row.productionId,
    },
    {
      source: 'productItem', label: '款号', slot: 'itemId',
      enabled: () => view('mpsId') && view('itemCode') && includesColumn('itemCode'), id: row => row.itemId,
    },
    {
      source: 'finishedInspection', label: '原检验单', slot: 'parentId',
      enabled: () => view('parentId') && includesColumn('parentNo'), id: row => row.parentId,
    },
    {
      source: 'qualityPlan', label: '检验方案', slot: 'planId',
      enabled: () => view('planId') && includesColumn('planName'), id: row => row.planId,
    },
  ]);
  const recordColumns = computed(() => [...displayedColumns.value, ...referenceColumns.value]);
</script>
<style scoped>
  .prenatal-filter {
    min-width: 120px;
  }
  .inspection-list {
    min-width: 0;
    container-type: inline-size;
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
