<template>
  <section v-if="permitted('query')" class="cooperation-list">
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
        <a-form-item v-if="kind === 'process' && view('mpsId')" class="query-form-item">
          <a-input v-model:value.trim="query.mpsNo" placeholder="搜索制单号" aria-label="制单号" allow-clear :maxlength="100" />
        </a-form-item>
        <a-form-item v-for="field in references" :key="field" class="query-form-item">
          <EntryField
            :kind="kind"
            :field="field"
            :row="criteria"
            :label="fieldTitle(field)"
            class="reference"
            v-on="{ change: selectReference.bind(null, field) }"
          />
          <ReferenceSummary v-if="criteria[field]" :kind="kind" :field="field" :row="criteria" view="list" :enabled="view(field)" />
        </a-form-item>
        <a-form-item v-if="view('date')" class="query-form-item" label="业务日期">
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
          <ReceiptReview
            v-if="kind === 'buyin' || kind === 'processin'"
            :kind="kind"
            :rows="list.targets"
            :disabled="blocked || editing"
            @saved="refresh"
          />
          <a-dropdown v-if="downstream.length" :trigger="['click']" :disabled="!transferReady">
            <a-button :disabled="!transferReady" :title="transferHint">转单<DownOutlined /></a-button>
            <template #overlay>
              <a-menu>
                <a-menu-item v-for="target in downstream" :key="target" @click="list.single && transfer(target, list.single)">{{
                  configs[target].title
                }}</a-menu-item>
              </a-menu>
            </template>
          </a-dropdown>
          <a-button
            v-for="op in operations"
            :key="op"
            :danger="['void', 'reverse', 'delete'].includes(op)"
            :disabled="!canExecute(op)"
            :title="hint(op)"
            @click="execute(op)"
            >{{ actions[op] }}</a-button
          >
          <a-button
            v-if="kind === 'material' && permitted('progress') && view('status') && view('lines')"
            :disabled="blocked || list.single?.status !== 'APPROVED'"
            :title="list.single?.status !== 'APPROVED' ? '请选择一张已审核的物料加工单' : undefined"
            @click="openProgress"
          >加工进度</a-button>
          <SettlementForm
            v-if="kind === 'settle'"
            group="coop"
            :document-row="list.single"
            :disabled="blocked || editing"
            :refresh-after-save="refreshSaved"
            @reload-list="refresh"
          />
          <a-button v-if="view('status')" :disabled="blocked || !list.single" :loading="historyLoading" @click="history">变更记录</a-button>
          <a-button
            v-if="adjustable"
            :disabled="blocked || !adjustableRow"
            :loading="adjustmentEditor?.loading"
            :title="adjustableRow ? undefined : '请选中一张已审核或已作废的加工单'"
            @click="openAdjustment"
            >调整与合同</a-button
          >
          <CooperationExcel v-if="applied" :kind="kind" :query="applied" @success="search" />
          <CompanyTools
            ref="company"
            :module="meta.resource"
            :columns="columns"
            :rows="rows"
            :targets="list.targets"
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
            @columns-state="referenceSettingsChanged"
            @update:model-value="setColumns"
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
          <template v-else-if="column.dataIndex === 'status' && states[text]">
            <a-tag :color="statusColors[text]">{{ states[text] }}</a-tag>
            <a-tag v-if="adjustmentPending(kind, record)" color="gold">调整待审</a-tag>
          </template>
          <span v-else-if="column.dataIndex === 'financeApproved'">{{ text === 'true' ? '是' : text === 'false' ? '否' : '—' }}</span>
          <span v-else-if="numeric.has(column.dataIndex)" class="decimal">{{ displayDecimal(text) }}</span>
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
    <ProcessingProgress v-if="progressId" :id="progressId" @close="progressId = undefined" />
    <ProcessingApproval v-if="approval" :key="approval.row.id" :job="approval" />
    <AdjustmentForm v-if="adjustable" ref="adjustmentEditor" :kind="adjustable" @reload-list="refreshSaved" />
    <CooperationForm ref="editor" :kind="kind" :ids="ids" @saved="refreshSaved" @transfer="transfer" />
    <CooperationForm v-if="destination" :key="destination" ref="transferEditor" :kind="destination" @saved="refreshSaved" />
    <a-modal v-model:open="historyOpen" title="变更记录 · 最近 100 次操作" :footer="null">
      <a-list :data-source="events" :pagination="{ pageSize: PAGE_SIZE, showSizeChanger: false }" size="small">
        <template #renderItem="{ item }"
          ><a-list-item
            ><strong>{{ item.operation }}</strong
            ><span class="event-time">{{ item.occurTime }}</span></a-list-item
          ></template
        >
      </a-list>
    </a-modal>
  </section>
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue';
  import { DownOutlined, UpOutlined, SearchOutlined, ReloadOutlined, PlusOutlined } from '@ant-design/icons-vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useRecordList, runRecordBatch } from '/@/components/framework/record-list';
  import SettlementForm from '/@/components/business/finance/settlement/form.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import FieldFilters from '/@/components/business/design/field-filters.vue';
  import FilterSettings from '/@/components/business/design/filter-settings.vue';
  import FilterPins from '/@/components/business/design/filter-pins.vue';
  import { provideDesign } from '/@/components/business/design/page-design';
  import {
    cooperationApi,
    canView,
    can,
    allowed,
    adjustmentPending,
    canTransfer,
    sourceCaption,
    targets,
    configs,
    captions,
    states,
    actions,
    numeric,
    labelKey,
    type DocumentRow,
    type Kind,
    type Line,
    type Option,
  } from '/@/api/business/cooperation/cooperation-api';
  import CooperationForm from '/@/components/business/cooperation/form.vue';
  import CooperationExcel from '/@/components/business/cooperation/CooperationExcel.vue';
  import AdjustmentForm from '/@/components/business/cooperation/adjustment/form.vue';
  import { adjustmentKind } from '/@/components/business/cooperation/adjustment/draft';
  import EntryField from '/@/components/business/cooperation/components/entry-field.vue';
  import ReferenceSummary from './components/reference-summary.vue';
  import { useCooperationFields } from './references';
  import ReceiptReview from '/@/components/business/stock/components/receipt-review.vue';
  import ProcessingProgress from '/@/components/business/cooperation/components/ProcessingProgress.vue';
  import ProcessingApproval from '/@/components/business/cooperation/components/processing-approval.vue';
  import { useProcessingApproval } from '/@/components/business/cooperation/components/processing-approval';

  const props = defineProps<{ kind: Kind }>();
  const kind = props.kind,
    meta = configs[kind],
    api = cooperationApi(kind),
    user = useUserStore();
  const view = (field: string) => canView(kind, field);
  const permitted = (op: string) => can(kind, op);
  const { approval, transitionWithPlan, stopApproval } = useProcessingApproval(kind);
  const canCreate = computed(() => permitted('add') && view('status') && (!meta.source || permitted('transfer')));
  const { searchable, activeCount, filters, schema } = provideDesign(meta.resource, true);
  const expanded = ref(false);
  const statuses = Object.keys(states).filter((s) => meta.posting || s !== 'POSTED');
  const statusColors: Record<string, string> = { DRAFT: 'gold', APPROVED: 'processing', POSTED: 'success', VOID: 'default' };
  const query = reactive({
    pageNum: 1,
    pageSize: PAGE_SIZE,
    status: '',
    keyword: '',
    mpsNo: '',
    extensionFilter: undefined as string | undefined,
    headerFilters: undefined as HeaderQuery['headerFilters'],
    headerSort: undefined as HeaderQuery['headerSort'],
  });
  const dates = ref<[string, string] | null>();
  const criteria = ref<Line>({});
  // 跟单员走公共人员筛选，支持“本人”和个人、公司默认条件。
  const references = computed(() => meta.headers.filter((f) => ['sourceId', 'factoryId', 'supplierId'].includes(f) && view(f)));
  function fieldTitle(field: string) {
    if (field === 'sourceId' && meta.source) return sourceCaption(kind);
    if (kind === 'consume' && field === 'totalQuantity') return '核销合计（含损耗）';
    return captions[field];
  }
  function selectReference(field: string, id?: string, option?: Option) {
    criteria.value[field] = id;
    criteria.value[labelKey(field)] = option?.label;
    search();
  }
  function dateChange(_: unknown, values?: (string | null)[] | null) {
    dates.value = values?.[0] && values[1] ? [values[0], values[1]] : null;
    search();
  }
  const baseFilters = computed(() => {
    const values: Record<string, string> = {};
    if (view('date') && dates.value) [values.beginDate, values.endDate] = dates.value;
    if (view('status') && query.status) values.status = query.status;
    if (view('number') && query.keyword) values.keyword = query.keyword;
    return values;
  });
  function applyDefaults(base: Record<string, string>) {
    query.status = view('status') && statuses.includes(base.status) ? base.status : '';
    query.keyword = view('number') ? base.keyword || '' : '';
    dates.value = view('date') && base.beginDate && base.endDate ? [base.beginDate, base.endDate] : null;
    query.mpsNo = '';
    Object.assign(query, { headerFilters: undefined, headerSort: undefined });
    criteria.value = {};
    search();
  }
  function reset() {
    filters.value = {};
    query.extensionFilter = undefined;
    expanded.value = false;
    applyDefaults({});
  }

  const rows = ref<DocumentRow[]>([]),
    total = ref(0),
    loading = ref(false),
    failed = ref(false),
    busy = ref(false);
  const company = ref<InstanceType<typeof CompanyTools>>();
  const editor = ref<InstanceType<typeof CooperationForm>>();
  const transferEditor = ref<InstanceType<typeof CooperationForm>>();
  const destination = ref<Kind>();
  const progressId = ref<string>();
  async function openProgress() {
    const session = captureSession(), row = list.single;
    if (kind !== 'material' || blocked.value || !row?.id || row.status !== 'APPROVED' || !(await leave())) return;
    if (isCurrentSession(session) && list.single === row && permitted('progress') && view('status') && view('lines')) progressId.value = row.id;
  }
  const ids = computed(() => rows.value.flatMap((row) => (row.id ? [row.id] : [])));
  const adjustmentEditor = ref<InstanceType<typeof AdjustmentForm>>();
  const adjustable = computed(() => adjustmentKind(kind));
  const adjustableRow = computed(() => {
    const row = list.single;
    return adjustable.value && (row?.status === 'APPROVED' || row?.status === 'VOID') ? row.id : undefined;
  });
  async function openAdjustment() {
    const session = captureSession(), id = adjustableRow.value;
    if (!id || blocked.value || !(await leave())) return;
    if (isCurrentSession(session) && adjustableRow.value === id && !blocked.value) await adjustmentEditor.value?.open(id);
  }
  const secondaryPanel = computed(() => !!transferEditor.value?.visible || !!adjustmentEditor.value?.visible || !!progressId.value);
  const editing = computed(() => !!editor.value?.visible || secondaryPanel.value);
  import { useUsageLink } from '/@/components/business/product/usage-link';
  if (['process', 'material', 'processin', 'processreturn', 'settle', 'consume', 'refund'].includes(kind) || meta.pick) useUsageLink(meta.resource, () => loading.value, async (id) => {
    if (blocked.value || editing.value || !editor.value) return false;
    list.clear();
    list.locate(id);
    await editor.value.open({ id });
  });
  const blocked = computed(
    () => busy.value || loading.value || editor.value?.busy || transferEditor.value?.busy || adjustmentEditor.value?.loading || secondaryPanel.value || !permitted('query')
  );
  const list = useRecordList<DocumentRow>(() => rows.value, {
    disabled: () => blocked.value,
    open: (row) =>
      company.value
        ? company.value.detail(row.id, () => editor.value?.open({ id: row.id, ids: ids.value }))
        : editor.value?.open({ id: row.id, ids: ids.value }),
    isOpen: () => !!editor.value?.visible,
    beforeLeave: () => leave(),
  });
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
  async function create(row?: DocumentRow) {
    const session = captureSession();
    if (blocked.value || !canCreate.value || !(await leave()) || !isCurrentSession(session) || !canCreate.value) return;
    await editor.value?.open(row ? { id: row.id, copy: true } : {});
  }
  const downstream = computed(() => targets(kind).filter((target) => canTransfer(kind, target)));
  const transferReady = computed(() => !!list.single && !blocked.value && downstream.value.some((target) => canTransfer(kind, target, list.single)));
  const transferHint = computed(() => (transferReady.value ? undefined : meta.posting ? '请选择一张已过账单据' : '请选择一张已审核单据'));
  async function transfer(target: Kind, row: DocumentRow) {
    const session = captureSession();
    if (blocked.value || !canTransfer(kind, target, row) || !(await leave()) || !isCurrentSession(session)) return;
    destination.value = target;
    await nextTick();
    if (!isCurrentSession(session) || !canTransfer(kind, target, row)) return;
    await transferEditor.value?.open({ sourceId: row.id, sourceName: row.number });
  }
  const operations = computed(() =>
    view('status') ? Object.keys(actions).filter((op) => permitted(op) && (meta.posting || !['post', 'reverse'].includes(op))) : []
  );
  function canExecute(op: string) {
    // 凭图审核须在详情查看本单图片，列表不可绕过。
    if (op === 'approve' && list.targets.some((row) => row.receiptImage)) return false;
    return !blocked.value && !editing.value && list.targets.length > 0 && list.targets.every((row) => allowed(kind, row, op));
  }
  const reasons: Record<string, string> = {
    approve: '草稿',
    unapprove: '已审核单据',
    post: '已审核单据',
    reverse: '已过账单据',
    void: '草稿或已审核单据',
    delete: '草稿或已作废单据',
  };
  function hint(op: string) {
    if (op === 'approve' && list.targets.some((row) => row.receiptImage)) return '请进入详情查看凭图后审核';
    if (['delete', 'unapprove', 'void'].includes(op) && list.targets.some((row) => adjustmentPending(kind, row))) return '请先处理待审调整申请';
    return canExecute(op) ? undefined : '请仅选择' + reasons[op];
  }
  async function execute(op: string) {
    if (!canExecute(op)) return;
    const token = generation;
    await runRecordBatch({
      action: actions[op],
      rows: list.targets,
      busy,
      label: (row) => (view('number') && row.number) || meta.title,
      execute: (row) => {
        if (generation !== token || !allowed(kind, row, op)) throw new Error('列表或权限已变化');
        return transitionWithPlan(op, row, () => generation === token);
      },
      refresh,
    });
  }

  const historyOpen = ref(false),
    historyLoading = ref(false);
  const events = ref<{ occurTime: string; operation: string }[]>([]);
  async function history() {
    const id = list.single?.id;
    if (!id || blocked.value || historyLoading.value || !view('status')) return;
    const session = captureSession(),
      token = generation;
    historyLoading.value = true;
    try {
      const { data } = await api.history(id);
      if (token !== generation || !isCurrentSession(session) || list.single?.id !== id || !view('status')) return;
      events.value = data;
      historyOpen.value = true;
    } catch {
      // 统一请求层展示失败原因，不复用上次的日志。
      events.value = [];
    } finally {
      historyLoading.value = false;
    }
  }

  const order = [
    ...(kind === 'buyin' || kind === 'processin' ? ['financeApproved'] : []),
    'number',
    'status',
    'date',
    'sourceId',
    'supplierId',
    'factoryId',
    'warehouseId',
    'dueDate',
    'totalQuantity',
    'totalAmount',
    'extraFee',
    'employeeId',
    'productionId',
    'mpsId',
    'processId',
    'contractId',
    'remark',
    'createByName',
    'createTime',
    'updateByName',
    'updateTime',
  ];
  const widths: Record<string, number> = {
    number: 225,
    status: meta.bom ? 180 : 112,
    date: 135,
    dueDate: 128,
    sourceId: 225,
    remark: 240,
    createTime: 174,
    updateTime: 174,
    employeeId: 142,
  };
  const baseColumns = computed(() =>
    order
      .filter((field) => ((!field.endsWith('Id') && field !== 'dueDate' && field !== 'extraFee') || meta.headers.includes(field)) && view(field))
      .map((field) => ({
        title: fieldTitle(field),
        dataIndex: labelKey(field),
        width: widths[field] ?? (field.endsWith('Id') ? 210 : 148),
        align: numeric.has(field) ? 'right' : 'left',
        ellipsis: true,
        headerQuery: true,
      }))
  );
  const baseKeys = computed(() => new Set(baseColumns.value.map((column) => column.dataIndex)));
  const columnKey = computed(() => Array.from(baseKeys.value).join(','));
  const columns = ref([...baseColumns.value]);
  const arrangedColumns = computed(() => company.value?.arranged ?? columns.value);
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => company.value, () => shownColumns.value,
  );
  const referenceColumns = useCooperationFields<DocumentRow>({
    kind, fields: meta.headers, rows: () => rows.value, view: 'list',
    visible: field => !loading.value && !failed.value && referenceVisible(labelKey(field)),
  });
  const shownColumns = computed(() => [...arrangedColumns.value, ...referenceColumns.value]);
  function setColumns(next: typeof columns.value) {
    columns.value = permittedColumns(next, (column) => baseKeys.value.has(column.dataIndex));
  }

  // 分页与导出共用最近一次成功发出的条件，输入框中尚未查询的值不影响结果。
  function conditions() {
    return {
      status: (view('status') && query.status) || undefined,
      keyword: (view('number') && query.keyword) || undefined,
      mpsNo: (kind === 'process' && view('mpsId') && query.mpsNo) || undefined,
      startDate: view('date') ? dates.value?.[0] : undefined,
      endDate: view('date') ? dates.value?.[1] : undefined,
      extensionFilter: query.extensionFilter,
      headerFilters: query.headerFilters?.map((filter) => ({ ...filter })),
      headerSort: query.headerSort && { ...query.headerSort },
      ...Object.fromEntries(references.value.map((field) => [field, criteria.value[field]])),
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
  function refreshSaved(id?: string) {
    return list.refreshAfterSave(refresh, id);
  }
  function page(num: number, size: number) {
    query.pageNum = query.pageSize === size ? num : 1;
    query.pageSize = size;
    list.clear();
    list.locate(undefined);
    void refresh();
  }
  async function load(params: ReturnType<typeof conditions>) {
    stopApproval();
    const token = ++generation,
      session = captureSession();
    historyOpen.value = false;
    if (!permitted('query')) {
      loading.value = false;
      return;
    }
    loading.value = true;
    failed.value = false;
    try {
      const { data } = await api.page({ ...params, pageNum: query.pageNum, pageSize: query.pageSize });
      if (generation !== token || !isCurrentSession(session) || !permitted('query')) return;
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
    [() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, () => permitted('query'), columnKey],
    () => {
      columns.value = [...baseColumns.value];
      applied.value = undefined;
      rows.value = [];
      total.value = 0;
      events.value = [];
      progressId.value = undefined;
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
</script>
<style scoped>
  .cooperation-list {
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
  .event-time,
  .status-summary {
    font-variant-numeric: tabular-nums;
  }
  .event-time,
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
