<template>
  <section v-if="can('query')" class="transport-page">
    <a-form :model="query" class="query-form" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="view('number')" class="query-form-item"
          ><a-input v-model:value.trim="query.number" placeholder="调运单号" allow-clear :maxlength="24"
        /></a-form-item>
        <a-form-item v-if="view('kind')" class="query-form-item">
          <a-select v-model:value="query.kind" placeholder="任务类型" allow-clear style="width: 150px" :options="choices(kinds)" />
        </a-form-item>
        <a-form-item v-if="view('status')" class="query-form-item">
          <a-select v-model:value="query.status" placeholder="状态" allow-clear style="width: 140px" :options="choices(states)" />
        </a-form-item>
        <FilterPins />
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit" :loading="loading"><SearchOutlined />查询</a-button>
            <a-button @click="reset"><ReloadOutlined />重置</a-button>
            <a-button v-if="searchable.length" type="link" @click="expanded = !expanded">动态筛选</a-button>
            <FilterSettings :base="defaults" @apply="applyDefaults" />
          </a-space>
        </a-form-item>
      </a-row>
      <FieldFilters v-show="expanded" inline-pins @change="query.extensionFilter = $event" />
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="can('add')" type="primary" :disabled="blocked" @click="create"><PlusOutlined />新建</a-button>
          <a-button :disabled="blocked || !list.single" @click="list.open(list.single)">详情</a-button>
          <a-button v-for="op in operations" :key="op" :disabled="blocked || editor?.visible" :danger="op === 'void'" @click="execute(op)">{{
            actions[op]
          }}</a-button>
          <a-button
            v-if="ticketAllowed && list.single?.kind === 'BOOKING' && ['APPROVED', 'FINISHED'].includes(list.single?.status || '')"
            :disabled="blocked"
            @click="preview"
            >打印预约票</a-button
          >
          <a-button v-if="view('status') && user.hasPermission('support:dataChangeLog:query')" :disabled="blocked || !list.single" @click="history"
            >变更记录</a-button
          >
          <CompanyTools ref="company" :module="resource" :columns="columns" :rows="rows" :targets="list.targets" inline-values @changed="refresh" />
        </div>
        <div class="table-setting-block">
          <TableOperator
            :table-id="TABLE_ID_CONST.BUSINESS.STOCK_TRANSPORT"
            :model-value="columns"
            :refresh="refresh"
            @update:model-value="setColumns"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>
      <a-alert v-if="failed" type="error" message="加载失败，请重新查询" show-icon />
      <RecordTable
        v-else
        v-bind="list.table"
        row-key="id"
        :columns="personalListColumns"
        :data-source="rows"
        :query="query"
        :loading="loading"
        :pagination="false"
        size="small"
        bordered
        :scroll="{ x: 'max-content' }"
        @query-change="search"
      >
        <template #bodyCell="{ column, record, text }">
          <template v-if="column.dataIndex === 'kind'">{{ kindName(record.kind) }}</template>
          <a-tag
            v-else-if="column.dataIndex === 'status'"
            :color="record.status === 'APPROVED' ? 'success' : record.status === 'DRAFT' ? 'gold' : undefined"
            >{{ stateName(record.status) }}</a-tag
          >
          <template v-else-if="names[column.dataIndex]">{{ text || '—' }}</template>
          <template v-else-if="column.dataIndex === 'warehouseName' || column.dataIndex === 'stockDocumentNumber'">{{ text || '—' }}</template>
        </template>
      </RecordTable>
      <div class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination
          :current="query.pageNum"
          :page-size="query.pageSize"
          :total="total"
          :disabled="blocked"
          show-less-items
          show-size-changer
          show-quick-jumper
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          @change="page"
        />
      </div>
    </a-card>
    <TransportForm ref="editor" :ids="rows.map((row) => row.id)" @reload-list="refreshSaved" />
    <a-modal :open="!!ticket" title="预约票预览" @cancel="ticket = undefined">
      <article v-if="ticket" class="transport-ticket">
        <h2>预约票 · {{ ticket.number }}</h2>
        <p>{{ ticket.date }} {{ ticket.warehouseName }} {{ ticket.destination }}</p>
        <p v-if="ticketWarehouse.columns.value.length" class="ticket-fields">
          <span v-for="column in ticketWarehouse.columns.value" :key="column.key">{{ column.title }} {{ column.companyDisplay(ticket) }}</span>
        </p>
        <p v-for="line in ticket.lines" :key="line.id">
          {{ line.sourceLabel }} {{ displayDecimal(line.quantity) }} 件 每箱 {{ line.capacity }} 件 共 {{ line.boxes }} 箱
          <span v-if="ticketLines.columns.value.length" class="ticket-fields">
            <span v-for="column in ticketLines.columns.value" :key="column.key">{{ column.title }} {{ column.companyDisplay(line) }}</span>
          </span>
        </p>
        <p>{{ ticket.remark }}</p>
      </article>
      <template #footer>
        <a-button @click="ticket = undefined">关闭</a-button>
        <a-button v-if="ticketWarehouse.failed.value || ticketLines.failed.value" type="link" @click="retryTicket">重试读取来源字段</a-button>
        <a-button type="primary" :loading="ticketLoading" @click="printPreview">打印预览</a-button>
      </template>
    </a-modal>
    <a-modal v-model:open="historyOpen" title="最近 100 次变更" :footer="null">
      <a-list :data-source="events" size="small"
        ><template #renderItem="{ item }"
          ><a-list-item>{{ item.operation }} {{ item.occurTime }}</a-list-item></template
        ></a-list
      >
    </a-modal>
  </section>
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
  import { PlusOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons-vue';
  import { message } from 'ant-design-vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { actions, availableActions, kinds, names, resource, states } from '/@/constants/business/stock/transport/transport-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { transportApi as api } from '/@/api/business/stock/transport/transport-api';
  import type { PageParamModel } from '/@/api/base-model/page-param-model';
  import type { Line, Persisted } from '/@/api/business/stock/transport/transport-model';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { displayDecimal } from '/@/lib/decimal';
  import { useRecordList, runRecordBatch } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import FieldFilters from '/@/components/business/design/field-filters.vue';
  import FilterPins from '/@/components/business/design/filter-pins.vue';
  import FilterSettings from '/@/components/business/design/filter-settings.vue';
  import { provideDesign } from '/@/components/business/design/page-design';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import { useTransportSources, warehouseVisible } from './transport-references';
  import TransportForm from '/@/views/business/stock/transport/form.vue';

  defineOptions({ name: 'StockTransportList' });
  const user = useUserStore();
  const can = (op: string) => user.permissionsReady && user.hasPermission('stock:transport:query') && user.hasPermission('stock:transport:' + op);
  const view = (key: string) => user.canViewField(resource, key);
  const kindName = (key: keyof typeof kinds) => kinds[key];
  const stateName = (key: keyof typeof states) => states[key];
  const choices = (dict: Record<string, string>) => Object.entries(dict).map(([value, label]) => ({ value, label }));
  const { searchable, filters, schema } = provideDesign(resource, true);
  const expanded = ref(false);
  const query = reactive<PageParamModel & { number?: string; kind?: string; status?: string; extensionFilter?: string }>({
    pageNum: 1,
    pageSize: PAGE_SIZE,
  });
  const defaults = computed(() =>
    Object.fromEntries(['number', 'kind', 'status'].filter((k) => view(k) && Reflect.get(query, k)).map((k) => [k, Reflect.get(query, k)]))
  );
  const rows = ref<Persisted[]>([]),
    total = ref(0),
    loading = ref(false),
    busy = ref(false),
    failed = ref(false);
  const events = ref<{ occurTime: string; operation: string }[]>([]),
    historyOpen = ref(false),
    ticket = ref<Persisted>();
  const company = ref<InstanceType<typeof CompanyTools>>();
  const editor = ref<InstanceType<typeof TransportForm>>();
  const blocked = computed(() => busy.value || loading.value || editor.value?.busy || !can('query'));
  const leave = async () => !editor.value?.visible || !!(await editor.value.requestClose());
  const list = useRecordList<Persisted>(() => rows.value, {
    disabled: () => !!blocked.value,
    open: (row) => (company.value ? company.value.detail(row.id, () => editor.value?.open(row.id)) : editor.value?.open(row.id)),
    isOpen: () => !!editor.value?.visible,
    beforeLeave: leave,
  });
  const ticketAllowed = computed(
    () => can('ticket') && ['number', 'status', 'kind', 'lines', 'sourceId', 'sourceType', 'quantity', 'capacity', 'boxes'].every(view)
  );
  const ticketWarehouse = useReferenceFields<Persisted>({
    source: 'basicWarehouse', label: '仓库', slot: 'ticket-warehouse', view: 'detail',
    rows: () => ticket.value ? [ticket.value] : [], id: row => row.warehouseId,
    enabled: () => ticketAllowed.value && !!ticket.value?.warehouseName && warehouseVisible(user),
  });
  const ticketLines = useTransportSources<Line>({
    kind: () => ticket.value?.kind, rows: () => ticket.value?.lines ?? [], view: 'detail',
    enabled: () => ticketAllowed.value && !!ticket.value,
  });
  const ticketLoading = computed(() => ticketWarehouse.loading.value || ticketLines.loading.value);
  function retryTicket() {
    if (ticketWarehouse.failed.value) void ticketWarehouse.reload();
    if (ticketLines.failed.value) void ticketLines.retry();
  }
  const operations = computed(() =>
    availableActions(list.single?.kind, list.single?.status).filter((op) => {
      if (!can(op) || !view('kind') || !view('status')) return false;
      if (list.single?.kind !== 'DISPATCH' && !['lines', 'sourceType', 'sourceId', 'quantity'].every(view)) return false;
      if (op === 'dispatch') return view('crew');
      if (op !== 'convert' && op !== 'cancelConversion') return true;
      if (!view('stockDocumentId') || !user.hasPermission('stock:selfin:query')) return false;
      return op === 'convert'
        ? view('date') && user.hasPermission('stock:selfin:add') && user.hasPermission('stock:selfin:transfer')
        : user.hasPermission('stock:selfin:void');
    })
  );
  const baseColumns = computed(() =>
    ['number', 'kind', 'status', 'date', 'warehouseId', 'destination', 'reference', 'crew', 'stockDocumentId', 'remark', 'createTime', 'updateTime']
      .filter(field => view(field) && (field !== 'warehouseId' || warehouseVisible(user)) &&
        (field !== 'stockDocumentId' || (user.hasPermission('stock:selfin:query') && user.canViewField('stockSelfin', 'number'))))
      .map((field) => ({
        title: names[field],
        dataIndex: field === 'warehouseId' ? 'warehouseName' : field === 'stockDocumentId' ? 'stockDocumentNumber' : field,
        width: ['kind', 'status', 'date'].includes(field) ? 125 : 200,
        ellipsis: true,
        headerQuery: field === 'warehouseId' || field === 'stockDocumentId' ? 'resize' as const : true,
      }))
  );
  const columns = ref([...baseColumns.value]);
  const visibleColumns = computed(() => company.value?.arranged ?? columns.value);
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => company.value, () => displayColumns.value
  );
  const shown = (key: string) => can('query') && !failed.value && referenceVisible(key);
  const listWarehouse = useReferenceFields<Persisted>({
    source: 'basicWarehouse', label: '仓库', slot: 'transport-warehouse', rows: () => rows.value,
    enabled: () => shown('warehouseName') && warehouseVisible(user), id: row => row.warehouseName ? row.warehouseId : undefined,
  });
  const listReceipt = useReferenceFields<Persisted>({
    source: 'stockSelfin', label: '已转入库单', slot: 'transport-receipt', rows: () => rows.value,
    enabled: () => shown('stockDocumentNumber') && view('stockDocumentId') && user.canViewField('stockSelfin', 'number'),
    id: row => row.stockDocumentNumber ? row.stockDocumentId : undefined,
  });
  const displayColumns = computed(() => [
    ...visibleColumns.value, ...listWarehouse.columns.value, ...listReceipt.columns.value,
  ]);
  function setColumns(next: typeof columns.value) {
    columns.value = permittedColumns(next, (c) => baseColumns.value.some((b) => b.dataIndex === c.dataIndex));
  }
  let generation = 0;
  function refreshSaved(id?: Persisted['id']) {
    if (id && list.single?.id !== id) list.clear();
    return list.refreshAfterSave(refresh, id);
  }
  async function refresh() {
    const seq = ++generation,
      session = captureSession();
    if (!can('query')) return;
    loading.value = true;
    failed.value = false;
    try {
      const { data } = await api.page({ ...query, number: query.number || undefined });
      if (seq !== generation || !isCurrentSession(session)) return;
      rows.value = data.list;
      total.value = Number(data.total);
    } catch {
      if (seq !== generation || !isCurrentSession(session)) return;
      failed.value = true;
      rows.value = [];
      total.value = 0;
    } finally {
      if (seq === generation) loading.value = false;
    }
  }
  function page(n: number, size: number) {
    query.pageNum = query.pageSize === size ? n : 1;
    query.pageSize = size;
    list.clear();
    list.locate(undefined);
    void refresh();
  }
  function search() {
    page(1, query.pageSize);
  }
  function applyDefaults(values: Record<string, string>) {
    query.number = view('number') ? values.number : undefined;
    query.kind = view('kind') && Object.hasOwn(kinds, values.kind) ? values.kind : undefined;
    query.status = view('status') && Object.hasOwn(states, values.status) ? values.status : undefined;
    search();
  }
  function reset() {
    query.headerFilters = undefined;
    query.headerSort = undefined;
    filters.value = {};
    query.extensionFilter = undefined;
    expanded.value = false;
    applyDefaults({});
  }
  async function create() {
    const session = captureSession();
    const missing = ['kind', 'date', 'destination'].filter((k) => !view(k) || !user.canEditField(resource + 'Create', k));
    if (missing.length) {
      message.warning('缺少新增填写权：' + missing.map((k) => names[k]).join('、'));
      return;
    }
    if (!blocked.value && (await leave()) && isCurrentSession(session) && can('add')) await editor.value?.open();
  }
  async function execute(op: keyof typeof actions) {
    const row = list.single,
      session = captureSession();
    if (!row || blocked.value || !operations.value.includes(op)) return;
    await runRecordBatch({
      action: actions[op],
      rows: [row],
      busy,
      label: (r) => r.number || '装运单',
      execute: (r) => {
        if (!isCurrentSession(session) || !operations.value.includes(op) || list.single?.id !== r.id) throw new Error('请重新选择当前单据');
        return api.execute(op, r);
      },
      refresh,
    });
  }
  async function preview() {
    const row = list.single,
      session = captureSession();
    if (!row || blocked.value || !ticketAllowed.value) return;
    busy.value = true;
    try {
      const { data } = await api.ticket(row.id);
      if (isCurrentSession(session) && ticketAllowed.value && list.single === row) ticket.value = data;
    } finally {
      busy.value = false;
    }
  }
  function printPreview() {
    if (ticket.value && ticketAllowed.value && !ticketLoading.value) window.print();
  }
  async function history() {
    const row = list.single,
      session = captureSession();
    if (!row || blocked.value || !view('status') || !user.hasPermission('support:dataChangeLog:query')) return;
    busy.value = true;
    try {
      const { data } = await api.history(row.id);
      if (isCurrentSession(session) && list.single === row && view('status') && user.hasPermission('support:dataChangeLog:query')) {
        events.value = data;
        historyOpen.value = true;
      }
    } finally {
      busy.value = false;
    }
  }
  watch(
    [() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, () => can('query')],
    () => {
      ticket.value = undefined;
      historyOpen.value = false;
      events.value = [];
      rows.value = [];
      total.value = 0;
      columns.value = [...baseColumns.value];
      loading.value = false;
      reset();
    },
    { immediate: true }
  );
  watch(
    () => schema.value?.revision,
    (v, old) => {
      if (old != null && v !== old) search();
    }
  );
  onBeforeUnmount(() => generation++);
</script>
<style scoped>
  .transport-page {
    min-width: 0;
  }
  .transport-ticket {
    overflow-wrap: anywhere;
  }
  .ticket-fields {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 16px;
    font-size: 12px;
    white-space: pre-wrap;
  }
  @media print {
    /* 打印时移除弹窗定位和滚动容器，让长票据按纸张自然分页。 */
    :global(html:has(.transport-ticket)),
    :global(body:has(.transport-ticket)) {
      height: auto !important;
      overflow: visible !important;
    }
    :global(body :has(.transport-ticket)) {
      display: contents !important;
    }
    :global(body:has(.transport-ticket) :not(:has(.transport-ticket), .transport-ticket, .transport-ticket *)) {
      display: none !important;
    }
    .transport-ticket {
      background: white;
      color: black;
      padding: 18mm;
    }
    /* 仓库和逐行来源字段只供屏幕核对，打印及另存 PDF 沿用原预约票。 */
    .transport-ticket .ticket-fields {
      display: none !important;
    }
    .transport-ticket p {
      break-inside: avoid;
      margin-bottom: 0.5em;
    }
    .transport-ticket p:nth-last-child(2) {
      break-after: avoid;
    }
  }
</style>
