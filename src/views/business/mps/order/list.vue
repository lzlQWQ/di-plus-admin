<template>
  <a-alert v-if="can('query') && !hasSource()" type="warning" show-icon message="请确认生产订单、款号和制单明细的查询与字段授权" />
  <section v-else-if="can('query')" class="mps-list">
    <a-form class="query-form" :model="query" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="view('status')" class="query-form-item">
          <a-radio-group v-model:value="query.status" aria-label="单据状态" button-style="solid" @change="search">
            <a-radio-button value="">全部</a-radio-button>
            <a-radio-button v-for="status in statuses" :key="status" :value="status">{{ states[status] }}</a-radio-button>
          </a-radio-group>
        </a-form-item>
        <a-form-item v-if="view('number')" class="query-form-item">
          <a-input v-model:value.trim="query.keyword" placeholder="搜索制单号" aria-label="单据编号" allow-clear :maxlength="100" />
        </a-form-item>
        <a-form-item v-if="transfer()" class="query-form-item">
          <CommonSelect
            v-model:value="query.productionId"
            type="mpsProduction"
            remote-search
            aria-label="生产订单"
            placeholder="生产订单"
            class="reference"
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
          <a-button v-if="transfer()" type="primary" :disabled="blocked" @click="create"><PlusOutlined />从生产订单下达</a-button>
          <a-button
            v-if="reverseOrder()"
            v-privilege="'mps:order:reverseOrder'"
            :disabled="blocked || editing || !canReverseMps()"
            :loading="openingReverse"
            :title="reverseHint"
            @click="startReverse"
          >独立制单并生成订单{{ reverseOrderEnabled === false ? '（未开启）' : '' }}</a-button>
          <a-button :disabled="blocked || !list.single" @click="list.open(list.single)">详情</a-button>
          <a-button
            v-for="entry in links"
            :key="entry.kind"
            :disabled="blocked || editing || !canFollow(list.single, entry.kind)"
            @click="follow(entry.kind, list.single)"
            >{{ entry.label }}</a-button
          >
          <a-button
            v-for="op in operations"
            :key="op"
            :danger="op === 'void' || op === 'delete'"
            :disabled="!canExecute(op)"
            :title="hint(op)"
            @click="execute(op)"
            >{{ actions[op] }}</a-button
          >
          <a-button v-if="canHistory" :disabled="blocked || !list.single" :loading="historyLoading" @click="history">变更记录</a-button>
          <a-button v-if="importDocument()" v-privilege="'mps:order:importDocument'" :disabled="blocked || editing" @click="openImport">整单导入</a-button>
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
          <a-tag v-else-if="column.dataIndex === 'status' && states[text]" :color="colors[text]">{{ states[text] }}</a-tag>
          <template v-else-if="column.dataIndex === 'cutAllowedFlag'">{{ text === true ? '是' : text === false ? '否' : '—' }}</template>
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
    <MpsForm ref="editor" :navigation="list.navigation" @reload-list="list.refreshAfterSave(refresh, $event)" />
    <component :is="reverseEditor" v-if="reverseEditor" ref="reversePanel" kind="productionOrder" :reverse-mps="api.reverseOrder" :can-reverse-mps="canReverseMps" @saved="refresh" />
    <ExcelImport
      v-if="importDocument()"
      ref="importer"
      title="整单导入生产制单"
      guidance="一行一张草稿。配码明细按款号、PO、颜色、尺码匹配，一格可填多行。请先下载模板查看说明，已占用的配码改用手工下达。"
      :api="mpsImportApi"
      :columns="importColumns"
      @success="refresh"
    />
    <a-modal v-model:open="historyOpen" title="变更记录" :footer="null">
      <a-list :data-source="events" :pagination="{ pageSize: PAGE_SIZE, showSizeChanger: false }" size="small">
        <template #renderItem="{ item }"
          ><a-list-item
            ><strong>{{ item.operation }}</strong
            ><span class="event-time">{{ auditTime(item.occurTime) }}</span></a-list-item
          ></template
        >
      </a-list>
    </a-modal>
  </section>
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { useProductionReferences } from '/@/components/business/mps/reference-columns';
  import { computed, nextTick, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue';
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

  import { mpsApi as api, mpsImportApi, type MpsImport } from '/@/api/business/mps/order/order-api';
  import ExcelImport from '/@/components/support/excel-import/ExcelImport.vue';
  import type { ExcelImportColumn } from '/@/components/support/excel-import/types';
  import type { MpsOrder, Query, Action } from '/@/api/business/mps/order/order-model';
  import {
    actions,
    operations as allOperations,
    colors,
    fromStatus,
    states,
    numeric,
    labelKey,
    titles,
    auditKeys,
    auditTime,
    useMpsAccess,
    useMpsLinks,
    meta,
  } from './access';
  import MpsForm from './form.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import { errorReporter } from '/@/lib/error-reporter';

  const user = useUserStore();
  const { links, canFollow, follow } = useMpsLinks();
  const { can, view, write, transfer, importDocument, reverseOrder, allowed, authorized, hasSource } = useMpsAccess();
  type ProductionEditor = typeof import('/@/components/business/order/form.vue')['default'];
  const reverseEditor = shallowRef<ProductionEditor>();
  const reversePanel = ref<InstanceType<ProductionEditor>>();
  const openingReverse = ref(false);
  const reverseOrderEnabled = ref<boolean>();
  const canReverseMps = () => reverseOrderEnabled.value === true && reverseOrder();
  const reverseHint = computed(() => {
    if (reverseOrderEnabled.value === true) return undefined;
    if (reverseOrderEnabled.value === false) return '公司未开启「允许制单并生成生产订单」，可从已审核的生产订单下达制单';
    return loading.value ? '正在核对独立制单设置' : '未能确认独立制单设置或操作权限，请刷新后重试';
  });
  // 独立制单始终打开全新正文，不透传已选制单或复制历史来源。
  async function startReverse() {
    if (blocked.value || editing.value || !canReverseMps()) return;
    const session = captureSession();
    openingReverse.value = true;
    try {
      reverseEditor.value ??= (await import('/@/components/business/order/form.vue')).default;
      await nextTick();
      if (isCurrentSession(session) && canReverseMps()) await reversePanel.value?.start();
    } finally {
      openingReverse.value = false;
    }
  }
  const importer = ref<{ open(): void }>();
  const importColumns = computed(() => {
    const columns: ExcelImportColumn<MpsImport>[] = [
      { field: 'productionNo', title: '生产订单号' },
      { field: 'date', title: '开单日期' },
      { field: 'dueDate', title: '交货日期' },
    ];
    if (write('remark', true)) columns.push({ field: 'remark', title: '制单备注' });
    columns.push({ field: 'lines', title: '配码明细', width: 380 });
    if (write('steps', true) && write('operationId', true) && view('operationCode')) columns.push({ field: 'steps', title: '工序明细', width: 320 });
    columns.push({ field: 'extensions', title: '单头动态字段', width: 280 });
    return columns;
  });
  function openImport() {
    if (!blocked.value && !editing.value && importDocument()) importer.value?.open();
  }
  const { searchable, activeCount, filters, schema } = provideDesign(meta.resource, true);
  const expanded = ref(false);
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
      productionId: undefined,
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

  const rows = ref<MpsOrder[]>([]),
    total = ref(0),
    loading = ref(false),
    failed = ref(false),
    busy = ref(false);
  const company = ref<InstanceType<typeof CompanyTools>>();
  const editor = ref<InstanceType<typeof MpsForm>>();
  const editing = computed(() => !!editor.value?.visible || !!reversePanel.value?.open);
  const blocked = computed(() => !!(busy.value || loading.value || editor.value?.busy || openingReverse.value || reversePanel.value?.open || !can('query')));
  const list = useRecordList<MpsOrder>(() => rows.value, {
    disabled: () => blocked.value,
    open: (row) => (company.value ? company.value.detail(row.id, () => editor.value?.showModal(row.id)) : editor.value?.showModal(row.id)),
    isOpen: () => !!editor.value?.visible,
    beforeLeave: () => leave(),
  });
  useUsageLink(
    meta.resource,
    () => loading.value,
    async (id) => {
      if (blocked.value || editing.value || !editor.value || !hasSource()) return false;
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
  async function create() {
    const session = captureSession();
    if (blocked.value || !transfer() || !(await leave()) || !isCurrentSession(session) || !transfer()) return;
    await editor.value?.showModal();
  }
  const operations = computed(() => allOperations.filter((op) => {
    if (!authorized(op)) return false;
    // 只根据当前查询明确给出的开关和许可展示操作，兼容未启用的公司。
    if (op === 'allowCut') return rows.value.some((row) => row.cutAllowanceRequired === true);
    if (op === 'cancelCut') return rows.value.some((row) => row.cutAllowedFlag === true);
    return true;
  }));
  function canExecute(op: Action) {
    return !blocked.value && !editing.value && list.targets.length > 0 && list.targets.every((row) => allowed(row, op));
  }
  function hint(op: Action) {
    if (editing.value) return '请先关闭详情';
    if (op === 'allowCut' && !canExecute(op)) return '请选择已审核、尚未允许开裁且有正件数的制单';
    if (op === 'cancelCut') return canExecute(op) ? '存在未作废裁剪计划时不能取消' : '请选择已审核且已允许开裁的制单';
    if (op === 'unapprove' && view('cutAllowedFlag') && list.targets.some((row) => row.cutAllowedFlag === true)) return '请先取消开裁';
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
          view('productionId') && row.productionNo,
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

  const order = ['number', 'status', 'cutAllowedFlag', 'productionId', 'date', 'dueDate', 'totalQuantity', 'remark', ...auditKeys];
  const widths: Record<string, number> = { number: 220, status: 108, cutAllowedFlag: 124, date: 132, dueDate: 132, remark: 220 };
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
  async function exportExcel() {
    if (!applied.value || blocked.value || exporting.value || !can('export')) return;
    exporting.value = true;
    try {
      await api.exportExcel({ ...applied.value, pageNum: 1, pageSize: query.pageSize });
    } catch {
      errorReporter.captureError(new Error('生产制单导出失败'));
    } finally {
      exporting.value = false;
    }
  }
  // 翻页和导出始终使用已执行的条件，不提交尚未查询的输入。
  function conditions() {
    return {
      status: view('status') ? query.status || undefined : undefined,
      keyword: view('number') ? query.keyword || undefined : undefined,
      startDate: view('date') ? dates.value?.[0] : undefined,
      endDate: view('date') ? dates.value?.[1] : undefined,
      productionId: transfer() ? query.productionId : undefined,
      extensionFilter: query.extensionFilter,
      headerFilters: query.headerFilters?.map(({ field, value }) => ({ field, value })),
      headerSort: query.headerSort && { ...query.headerSort },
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
    if (!hasSource()) {
      reverseOrderEnabled.value = undefined;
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
      reverseOrderEnabled.value = data.reverseOrderEnabled;
      applied.value = params;
    } catch {
      if (generation !== token || !isCurrentSession(session)) return;
      rows.value = [];
      total.value = 0;
      reverseOrderEnabled.value = undefined;
      applied.value = undefined;
      failed.value = true;
    } finally {
      if (generation === token) loading.value = false;
    }
  }
  watch(
    [() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, () => can('query'), columnKey],
    () => {
      columns.value = [...baseColumns.value];
      reverseOrderEnabled.value = undefined;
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
  });

  const displayedColumns = computed(() => company.value?.arranged ?? columns.value);
  const { columns: personalListColumns, visible: includesColumn, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => company.value, () => recordColumns.value
  );
  const referenceColumns = useProductionReferences(() => rows.value, [
    {
      source: 'productionOrder', label: '生产订单', slot: 'productionId',
      enabled: () => view('productionId') && includesColumn('productionNo'), id: row => row.productionId,
    },
  ]);
  const recordColumns = computed(() => [...displayedColumns.value, ...referenceColumns.value]);
</script>
<style scoped>
  .mps-list {
    min-width: 0;
    container-type: inline-size;
  }
  .reference {
    width: 210px;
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
