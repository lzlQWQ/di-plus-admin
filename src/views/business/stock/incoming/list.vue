<template>
  <section v-if="can('query')" class="incoming-list">
    <a-form class="query-form" :model="query" @finish="search">
      <a-row class="query-form-row">
        <a-form-item class="query-form-item" label="关键字">
          <a-input v-model:value.trim="query.keyword" placeholder="单号、板号、客户款号、收货条码" :maxlength="100" allow-clear />
        </a-form-item>
        <a-form-item v-if="view('kind')" class="query-form-item" label="业务">
          <a-select v-model:value="query.kind" allow-clear style="width: 140px" placeholder="全部" :options="kinds" @change="clearReturnable" />
        </a-form-item>
        <a-form-item v-if="canPending" class="query-form-item">
          <a-checkbox v-model:checked="query.pending" @change="clearReturnable">仅剩余可转</a-checkbox>
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit" :loading="loading">查询</a-button>
            <a-button @click="reset">重置</a-button>
            <QuickFilter
              module="stockIncoming"
              :value="query.extensionFilter"
              @apply="
                (v) => {
                  query.extensionFilter = v;
                  search();
                }
              "
            />
          </a-space>
        </a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div v-if="canPending" class="incoming-queues">
        <a-space wrap>
          <a-button
            v-for="item in queues"
            :key="item.kind"
            :type="query.kind === item.kind && query.pending ? 'primary' : 'default'"
            @click="queue(item.kind)"
            >{{ item.label }}</a-button
          >
          <a-button
            v-if="canReturnQueue"
            :type="query.returnable ? 'primary' : 'default'"
            :aria-pressed="!!query.returnable"
            @click="toggleReturnable"
            >可退发货</a-button
          >
          <a-button v-if="view('number') && view('boardNumber') && view('boardId')" :disabled="!traceBoardId" @click="trace">按板追溯</a-button>
          <a-tag v-if="query.boardId" closable @close="reset">当前板及全部关联单</a-tag>
        </a-space>
      </div>
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="can('add')" type="primary" :disabled="blocked" @click="create()">做板</a-button>
          <a-button v-if="can('directReceive')" :disabled="blocked" @click="create('directReceive')">直接收货</a-button>
          <a-button :disabled="blocked || !list.single" @click="list.open(list.single)">详情</a-button>
          <a-button v-for="op in nextDocs" :key="op" :disabled="blocked" @click="create(op)">
            {{ kindLabels[targetKind(op, list.single?.kind)] }}
          </a-button>
          <a-button v-for="op in actions" :key="op" :disabled="blocked" :danger="op === 'reverse' || op === 'cancel'" @click="execute(op)">{{
            writes[op]
          }}</a-button>
          <a-button v-if="can('export')" v-privilege="'stock:incoming:export'" :disabled="blocked || !applied" @click="download">导出</a-button>
          <CompanyTools
            ref="company"
            module="stockIncoming"
            :columns="visible"
            :rows="rows"
            :targets="list.targets"
            inline-values
            @changed="refresh"
          />
        </div>
        <div class="table-setting-block">
          <TableOperator
            :key="signature"
            :table-id="TABLE_ID_CONST.BUSINESS.STOCK_INCOMING"
            :model-value="visible"
            :refresh="refresh"
            @update:model-value="setColumns"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>
      <a-alert v-if="failed" type="error" message="加载失败，请刷新重试" show-icon />
      <RecordTable
        v-else
        v-bind="list.table"
        :columns="personalListColumns"
        :data-source="rows"
        :loading="loading"
        :pagination="false"
        row-key="id"
        size="small"
        bordered
        :scroll="{ x: 'max-content' }"
        :query="query"
        @query-change="search"
      >
        <template #bodyCell="{ column, text, record }">
          <a-tag v-if="column.dataIndex === 'status'">{{ stateName(text) }}</a-tag>
          <span v-else-if="column.dataIndex === 'kind'">{{ isDirectReceipt(record, view) ? '直接收货' : kindName(text) }}</span>
          <span v-else-if="column.dataIndex === 'incomingProcessIds'">{{ view('incomingProcessIds') ? processText(record) : '' }}</span>
          <span v-else-if="decimals.has(column.dataIndex)">{{ displayDecimal(text) }}</span>
        </template>
      </RecordTable>
      <div class="query-table-page">
        <span class="record-count">
          已选 {{ list.selected.length }} 条
          <template v-if="selectedBalance"> · 可退 {{ displayDecimal(selectedBalance) }}</template>
        </span>
        <a-pagination
          :current="query.pageNum"
          :page-size="query.pageSize"
          :total="total"
          :disabled="blocked"
          show-size-changer
          show-quick-jumper
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          @change="changePage"
        />
      </div>
    </a-card>
    <IncomingForm ref="editor" :navigation="list.navigation" @reload-list="reloadSaved" />
  </section>
  <a-result v-else status="403" title="没有来料查询权限" />
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { computed, ref, reactive, watch } from 'vue';
  import { Modal, message } from 'ant-design-vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { incomingApi } from '/@/api/business/stock/incoming/incoming-api';
  import {
    labels,
    columns,
    decimals,
    transitions,
    transfers,
    targetKind,
    kindLabels,
    statusLabels,
    writes,
    type IncomingKind,
    type IncomingStatus,
    type IncomingQuery,
    type IncomingRow,
    type Transition,
    canReadProcesses,
    processText,
    isDirectReceipt,
    canSelectReturns,
    returnBalance,
    type CreateAction,
  } from '/@/api/business/stock/incoming/incoming-model';
  import IncomingForm from './form.vue';
  import { useIncomingReferences } from './references';

  defineOptions({ name: 'StockIncomingList' });
  const user = useUserStore();
  const can = (op: string) => user.hasPermission('stock:incoming:' + op);
  const view = (key: string) => key === 'incomingProcessIds' ? canReadProcesses(user) :
    user.canViewField('stockIncoming', key) && (!key.endsWith('Number') || user.canViewField('stockIncoming', 'number'));
  const canPending = computed(() => ['kind', 'available', 'status'].every(view));
  const canReturnQueue = computed(() => canSelectReturns(can, view));
  const kinds = Object.entries(kindLabels).map(([value, label]) => ({ value, label }));
  const queues = [
    { kind: 'BOARD', label: '待收' },
    { kind: 'RECEIPT', label: '待发' },
    { kind: 'SHIPMENT', label: '待结' },
    { kind: 'RETURN', label: '待抵减' },
  ] as const;
  const stateName = (s: IncomingStatus) => statusLabels[s];
  const kindName = (k: IncomingKind) => kindLabels[k];
  const query = reactive<IncomingQuery>({ pageNum: 1, pageSize: PAGE_SIZE });
  const applied = ref<IncomingQuery>();
  const rows = ref<IncomingRow[]>([]);
  const total = ref(0);
  const loading = ref(false);
  const busy = ref(false);
  const failed = ref(false);
  const company = ref<InstanceType<typeof CompanyTools>>();
  const editor = ref<InstanceType<typeof IncomingForm>>();
  const blocked = computed(() => loading.value || busy.value || !!editor.value?.busy || !can('query'));
  const base = computed(() =>
    columns.filter(view).map((dataIndex) => ({
      dataIndex, title: labels[dataIndex], width: dataIndex.includes('umber') ? 195 : 145, ellipsis: true,
      ...(dataIndex === 'incomingProcessIds' ? {
        width: 255, headerQuery: 'resize' as const, headerValue: processText, companyDisplay: processText,
      } : {}),
    }))
  );
  const visible = ref([...base.value]);
  const tableColumns = computed(() => company.value?.arranged ?? visible.value);
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => visible.value, () => company.value, () => [...tableColumns.value, ...referenceColumns.value]
  );
  const referenceColumns = useIncomingReferences(
    () => rows.value,
    (field) => can('query') && !failed.value && !!company.value && referenceVisible(field),
    view
  );
  const signature = computed(() => base.value.map((c) => c.dataIndex).join(','));
  function setColumns(next: typeof visible.value) {
    visible.value = permittedColumns(next, (col) => view(col.dataIndex));
  }
  const list = useRecordList<IncomingRow>(() => rows.value, {
    open: (row) => (company.value ? company.value.detail(row.id, () => editor.value?.showModal(row)) : editor.value?.showModal(row)),
    disabled: () => blocked.value,
    isOpen: () => !!editor.value?.open,
    beforeLeave: () => leave(),
  });
  const actions = computed(() => (list.single?.status ? transitions[list.single.status].filter(can) : []));
  const selectedBalance = computed(() => returnBalance(list.single, can, view));
  const nextDocs = computed(() =>
    list.single?.kind && list.single.status === 'POSTED'
      ? transfers[list.single.kind].filter((op) => can(op) && (op !== 'return' || !!selectedBalance.value))
      : []
  );
  async function leave() {
    return !editor.value?.open || !!(await editor.value.requestClose());
  }
  async function create(op?: CreateAction) {
    const session = captureSession();
    const row = op && op !== 'directReceive' ? list.single : undefined;
    if (blocked.value || !can(op ?? 'add') || (op && op !== 'directReceive' && !nextDocs.value.includes(op)) || !(await leave())) return;
    if (isCurrentSession(session)) await editor.value?.showModal(row, op);
  }
  let ticket = 0;
  async function refresh() {
    if (!can('query') || !(await leave())) return;
    return loadPage();
  }
  function reloadSaved(id?: IncomingRow['id']) {
    if (id && list.single?.id !== id) list.clear();
    return list.refreshAfterSave(() => loadPage(true), id);
  }
  async function loadPage(retained = false) {
    if (!can('query')) return;
    const seq = ++ticket;
    const session = captureSession();
    loading.value = true;
    if (!retained) list.clear();
    applied.value = undefined;
    failed.value = false;
    try {
      const filter = JSON.parse(JSON.stringify(query)) as IncomingQuery;
      const { data } = await incomingApi.queryPage(filter);
      if (seq !== ticket || !isCurrentSession(session)) return;
      rows.value = data.list;
      total.value = data.total;
      applied.value = filter;
    } catch {
      if (seq === ticket) {
        failed.value = true;
        rows.value = [];
        total.value = 0;
      }
    } finally {
      if (seq === ticket) loading.value = false;
    }
  }
  function search() {
    query.pageNum = 1;
    void refresh();
  }
  function reset() {
    Object.assign(query, {
      keyword: undefined,
      boardId: undefined,
      kind: undefined,
      pending: false,
      returnable: undefined,
      extensionFilter: undefined,
      headerFilters: undefined,
      headerSort: undefined,
    });
    search();
  }
  function clearReturnable() {
    query.returnable = undefined;
  }
  function toggleReturnable() {
    if (blocked.value || !canReturnQueue.value) return;
    query.returnable = query.returnable ? undefined : true;
    query.kind = 'SHIPMENT';
    query.pending = false;
    search();
  }
  function queue(kind: IncomingKind) {
    clearReturnable();
    query.kind = kind;
    query.pending = true;
    search();
  }
  const traceBoardId = computed(() => {
    const row = list.single;
    return row?.boardId ?? (row?.kind === 'BOARD' ? row.id : undefined);
  });
  function trace() {
    if (traceBoardId.value) resetTrace(traceBoardId.value);
  }
  function resetTrace(boardId: IncomingRow['id']) {
    Object.assign(query, {
      boardId,
      kind: undefined,
      pending: false,
      returnable: undefined,
      keyword: undefined,
      extensionFilter: undefined,
      headerFilters: undefined,
      headerSort: undefined,
    });
    search();
  }
  function changePage(pageNum: number, pageSize: number) {
    Object.assign(query, { pageNum, pageSize });
    void refresh();
  }
  async function download() {
    if (!applied.value || blocked.value || !can('export')) return;
    busy.value = true;
    try {
      await incomingApi.exportExcel(applied.value);
    } finally {
      busy.value = false;
    }
  }
  async function execute(op: Transition) {
    const row = list.single;
    if (!row || blocked.value || !actions.value.includes(op) || !(await leave())) return;
    const session = captureSession();
    Modal.confirm({
      title: '确认' + writes[op] + '所选单据？',
      content: row.number,
      okText: '确认',
      cancelText: '取消',
      async onOk() {
        if (!isCurrentSession(session) || blocked.value || !can(op)) return;
        busy.value = true;
        try {
          await incomingApi[op]({ id: row.id, version: row.version });
          message.success(writes[op] + '成功');
          await refresh();
        } finally {
          busy.value = false;
        }
      },
    });
  }
  watch(
    [signature, () => can('query'), canReturnQueue],
    () => {
      ++ticket;
      loading.value = false;
      rows.value = [];
      total.value = 0;
      list.clear();
      visible.value = [...base.value];
      if (can('query')) reset();
    },
    { immediate: true }
  );
</script>
<style scoped>
  .incoming-queues {
    margin-bottom: 12px;
  }
  .incoming-list {
    min-width: 0;
  }
</style>
