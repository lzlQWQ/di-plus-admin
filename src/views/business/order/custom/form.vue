<template>
  <RecordPanel
    ref="panel"
    :open="visible"
    :title="title"
    :navigation="original ? navigation : undefined"
    :busy="busy"
    :draft="tracked"
    :dirty="dirty"
    :change-labels="titles"
    :tracking-ready="extra.ready.value"
    :save-changes="editable ? save : undefined"
    save-label="保存草稿"
    @close="reset"
  >
    <RecordSection title="单据信息">
      <template #meta>
        <a-tag v-if="draft.status">{{ states[draft.status] }}</a-tag>
        <a-button type="link" @click="collapsed = !collapsed">{{ collapsed ? '展开单头' : '收起单头' }}</a-button>
      </template>
      <div v-show="!collapsed">
        <a-form :model="draft" layout="vertical" class="head">
          <a-form-item v-if="notice && view('salesId')" label="销售订单" required>
            <a-space wrap>
              <span>{{ draft.salesNumber || '尚未引入' }}</span>
              <a-button v-if="mayImport" :disabled="busy" @click="openSales">引入销售明细</a-button>
            </a-space>
          </a-form-item>
          <a-form-item v-if="view('customerId')" label="客户" data-design-field="customerId" required>
            <CommonSelect
              v-if="!notice && write('customerId')"
              v-model:value="draft.customerId"
              type="salesOrder"
              :params="customerParams"
              remote-search
              :historical-labels="labels(original?.customerId, original?.customerName)"
              aria-label="客户"
              :disabled="busy"
            />
            <span v-else>{{ draft.customerName || '—' }}</span>
          </a-form-item>
          <a-form-item v-if="view('dueDate')" label="交货日期" data-design-field="dueDate" required>
            <a-date-picker v-if="!notice && write('dueDate')" v-model:value="draft.dueDate" value-format="YYYY-MM-DD" :disabled="busy" />
            <span v-else>{{ draft.dueDate || '—' }}</span>
          </a-form-item>
          <a-form-item v-if="view('remark') && extra.design.shown('remark')" label="定制要求" data-design-field="remark">
            <a-textarea v-model:value="draft.remark" :disabled="busy || !write('remark')" :maxlength="500" :auto-size="{ minRows: 1, maxRows: 4 }" />
          </a-form-item>
        </a-form>
        <InlineFields :disabled="!editable || busy" :unsaved="dirty || busy" />
      </div>
    </RecordSection>
    <RecordSection v-if="view('lines')" title="单据明细">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="!notice && mayAppend" :disabled="busy" @click="append">添加明细</a-button>
          <RowSettings group="lines" :disabled="busy || dirty" />
        </div>
      </div>
      <RecordTable
        :table-id="TABLE_ID_CONST.BUSINESS.ORDER_CUSTOM_LINE"
        :columns="columns"
        :row-key="rowKey"
        :data-source="draft.lines || []"
        size="small"
        bordered
        :pagination="false"
        :scroll="{ x: 'max-content', y: 360 }"
      >
        <template #bodyCell="{ column, record, text }">
          <RowCell v-if="column.dynamic" :item="column.dynamic" :rows="[record]" group="lines" :editable="write('lines') && !busy" />
          <template v-else-if="column.dataIndex === 'skuId'">
            <CommonSelect
              v-if="!notice && write('skuId')"
              v-model:value="record.skuId"
              type="salesOrder"
              :params="skuParams"
              remote-search
              :historical-labels="labels(record.skuId, record.skuLabel)"
              aria-label="款色码规格"
              :disabled="busy"
              @option-change="(_id?: Id, label?: string) => (record.skuLabel = label)"
            />
            <span v-else>{{ record.skuLabel || '—' }}</span>
          </template>
          <template v-else-if="column.dataIndex === 'quantity'">
            <DecimalNumber v-if="!notice && write('quantity')" v-model:value="record.quantity" :controls="false" aria-label="件数" :disabled="busy" />
            <span v-else>{{ displayDecimal(text) }}</span>
          </template>
          <a-input
            v-else-if="column.dataIndex === 'lineRemark' && write('lineRemark')"
            v-model:value="record.lineRemark"
            :disabled="busy"
            :maxlength="500"
            aria-label="明细说明"
          />
          <a-button v-else-if="column.dataIndex === 'remove'" type="link" danger :disabled="busy" @click="remove(record)">移除</a-button>
          <span v-else>{{ text || '—' }}</span>
        </template>
      </RecordTable>
    </RecordSection>
    <template #footer="{ close }">
      <a-space wrap>
        <a-button :disabled="busy" @click="close">{{ editable ? '取消' : '关闭' }}</a-button>
        <a-button v-if="editable" type="primary" :loading="busy" :disabled="!!original && !dirty" @click="save">保存草稿</a-button>
        <a-button
          v-for="op in operations"
          :key="op"
          :danger="op === 'cancel' || op === 'reverse'"
          :disabled="busy || dirty"
          @click="confirmAction(op)"
          >{{ actions[op].title }}</a-button
        >
        <a-button v-if="original && view('status') && user.hasPermission('support:dataChangeLog:query')" :disabled="busy" @click="history"
          >变更记录</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
  <a-modal
    v-model:open="picker"
    title="从已审核销售单引入明细"
    width="min(920px,96vw)"
    :confirm-loading="loadingSource"
    :ok-button-props="{ disabled: !checked.length || !source }"
    ok-text="引入选中行"
    @ok="acceptSales"
  >
    <a-space wrap>
      <a-input-search
        v-if="!original"
        v-model:value="keyword"
        placeholder="按销售单号查找"
        allow-clear
        :loading="loadingSource"
        @search="findSales()"
      />
      <a-select
        v-if="!original"
        style="width: 260px"
        :value="source?.id"
        placeholder="请选择销售订单"
        :disabled="loadingSource"
        :options="choices.map((c: SalesOrder) => ({ label: c.number, value: c.id }))"
        @change="selectSales"
      />
      <span v-else>{{ source?.number }}</span>
      <a-pagination
        v-if="!original && sourceTotal > PAGE_SIZE"
        :current="sourcePage"
        :page-size="PAGE_SIZE"
        :total="sourceTotal"
        simple
        :disabled="loadingSource"
        :show-size-changer="false"
        @change="findSales"
      />
    </a-space>
    <RecordTable
      :table-id="TABLE_ID_CONST.BUSINESS.ORDER_CUSTOM_SOURCE"
      :columns="sourceColumns"
      row-key="id"
      :loading="loadingSource"
      :data-source="candidates"
      :row-selection="{ selectedRowKeys: checked, onChange: (ids: Id[]) => (checked = ids) }"
      size="small"
      bordered
      :pagination="false"
      :scroll="{ x: 'max-content', y: 360 }"
    />
  </a-modal>
  <a-modal v-model:open="historyOpen" title="变更记录" :footer="null">
    <a-list size="small" :data-source="events">
      <template #renderItem="{ item }"
        ><a-list-item>{{ item.operation }} · {{ item.occurTime }}</a-list-item></template
      >
    </a-list>
  </a-modal>
</template>
<script setup lang="ts">
  import { computed, ref, watch, onBeforeUnmount } from 'vue';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { Modal, message } from 'ant-design-vue';
  import type { Id } from '/@/types/id';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import { provideRowSheet, useRowColumns } from '/@/components/business/design/row-columns';
  import { draftValue } from '/@/components/framework/record-panel/draft-value';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { displayDecimal } from '/@/lib/decimal';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { customApi as api } from '/@/api/business/order/custom/custom-api';
  import {
    actions,
    allowedActions,
    headerBody,
    lineBody,
    kinds,
    resource,
    states,
    titles,
    type Action,
    type CustomOrder,
    type Kind,
    type Line,
  } from '/@/api/business/order/custom/custom-model';
  import { salesApi } from '/@/api/business/sales/order/order-api';
  import type { SalesOrder } from '/@/api/business/sales/order/order-model';
  import { customerParams, skuParams, useSalesAccess, numberIssue } from '/@/views/business/sales/order/access';

  defineProps<{ navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [] }>();
  const user = useUserStore(),
    sales = useSalesAccess();
  const extra = useInlineFields(resource),
    rows = useRowColumns(extra.design);
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const visible = ref(false),
    busy = ref(false),
    collapsed = ref(false);
  const draft = ref<Partial<CustomOrder>>({}),
    original = ref<CustomOrder>(),
    initial = ref('');
  const can = (op: string) => user.permissionsReady && user.hasPermission('order:custom:query') && user.hasPermission('order:custom:' + op);
  const view = (key: string) => can('query') && user.canViewField(resource, key) && (!['customerId', 'skuId'].includes(key) || sales.view(key));
  const notice = computed(() => draft.value.kind === 'NOTICE');
  const title = computed(() => (draft.value.kind ? kinds[draft.value.kind] : '单据') + (draft.value.number ? ' · ' + draft.value.number : ''));
  const editable = computed(
    () => view('status') && view('kind') && (original.value ? can('update') && original.value.status === 'DRAFT' : can('add'))
  );
  const writable = (key: string, add: boolean) => view(key) && user.canEditField(add ? resource + 'Create' : resource, key);
  const write = (key: string) =>
    editable.value &&
    writable(key, !original.value) &&
    (!['skuId', 'quantity', 'lineRemark', 'salesLineId'].includes(key) || writable('lines', !original.value));
  const mayAppend = computed(() => write('lines') && write('skuId') && write('quantity'));
  const mayImport = computed(
    () =>
      notice.value &&
      mayAppend.value &&
      can('importSales') &&
      write('salesLineId') &&
      view('salesId') &&
      ['number', 'dueDate', 'customerId', 'skuId', 'quantity', 'status', 'lineClosed'].every(sales.view)
  );
  const operations = computed(() =>
    original.value && view('status') && view('kind')
      ? allowedActions(original.value, (op) => {
          if (op !== 'produce' && op !== 'reverse') return can(op);
          return (
            can(op) &&
            view('productionId') &&
            sales.can('produce') &&
            user.hasPermission('order:productionorder:query') &&
            user.hasPermission('order:productionorder:' + (op === 'produce' ? 'add' : 'cancel'))
          );
        })
      : []
  );
  const tracked = computed(() => ({ ...draft.value, extensions: extra.design.values.value }));
  const dirty = computed(() => visible.value && (initial.value !== draftValue(draft.value) || extra.dirty.value));
  const labels = (id?: Id, label?: string) => (id && label ? { [id]: label } : {});
  const columns = computed(() => [
    ...['skuId', 'quantity', 'lineRemark', 'productionId']
      .filter((key) => view(key) && (key !== 'productionId' || notice.value))
      .map((key) => ({
        title: titles[key],
        dataIndex: key === 'productionId' ? 'productionNo' : key,
        width: key === 'skuId' ? 330 : key === 'quantity' ? 140 : 220,
      })),
    ...rows.columns('lines'),
    ...(mayAppend.value && (!notice.value || mayImport.value) ? [{ title: '操作', dataIndex: 'remove', width: 80 }] : []),
  ]);
  provideRowSheet(
    () => draft.value,
    () => write('lines'),
    () => original.value
  );
  const local = new WeakMap<Line, string>();
  let seq = 0,
    epoch = 0,
    session = captureSession();
  function rowKey(row: Line) {
    if (row.id) return row.id;
    if (!local.has(row)) local.set(row, 'new-' + ++seq);
    return local.get(row)!;
  }
  function append() {
    if (mayAppend.value && !notice.value) draft.value.lines?.push({});
  }
  function remove(row: Line) {
    draft.value.lines = draft.value.lines?.filter((item) => item !== row);
  }
  const picker = ref(false),
    loadingSource = ref(false),
    keyword = ref('');
  const choices = ref<SalesOrder[]>([]),
    source = ref<SalesOrder>(),
    checked = ref<Id[]>([]);
  const sourceTotal = ref(0),
    sourcePage = ref(1);
  const candidates = computed(() =>
    (source.value?.lines || []).filter(
      (row) =>
        row.id && row.skuId && row.quantity && row.lineClosed === 'false' && !draft.value.lines?.some((existing) => existing.salesLineId === row.id)
    )
  );
  const sourceColumns = computed(() => [
    { title: '款色码规格', dataIndex: 'skuLabel', width: 320 },
    ...(sales.view('po') ? [{ title: 'PO', dataIndex: 'po', width: 180 }] : []),
    { title: '件数', dataIndex: 'quantity', width: 150 },
  ]);
  function openSales() {
    if (!mayImport.value || busy.value) return;
    picker.value = true;
    keyword.value = '';
    source.value = undefined;
    choices.value = [];
    checked.value = [];
    sourceTotal.value = 0;
    if (draft.value.salesId) void selectSales(draft.value.salesId);
    else void findSales();
  }
  async function findSales(pageNum = 1) {
    if (!mayImport.value || loadingSource.value) return;
    const ticket = epoch;
    loadingSource.value = true;
    source.value = undefined;
    checked.value = [];
    try {
      const { data } = await salesApi.page({ pageNum, pageSize: PAGE_SIZE, keyword: keyword.value.trim(), status: 'APPROVED' });
      if (ticket !== epoch || !isCurrentSession(session)) return;
      sourcePage.value = pageNum;
      sourceTotal.value = Number(data.total);
      choices.value = data.list.filter((row) => !!row.number && !!row.customerId);
      if (!choices.value.length) message.info('没有符合条件的已审核销售单');
    } finally {
      loadingSource.value = false;
    }
  }
  async function selectSales(id: Id) {
    if (!mayImport.value || loadingSource.value) return;
    if (draft.value.lines?.length && draft.value.salesId !== id) {
      message.warning('同一通知只能选择一张销售单');
      return;
    }
    const ticket = epoch;
    source.value = undefined;
    checked.value = [];
    loadingSource.value = true;
    try {
      const { data } = await salesApi.detail(id);
      if (ticket !== epoch || !isCurrentSession(session) || !mayImport.value) return;
      if (data.status !== 'APPROVED' || !data.customerId || !data.dueDate) return message.warning('来源不可用');
      source.value = data;
    } finally {
      loadingSource.value = false;
    }
  }
  function acceptSales() {
    const sale = source.value;
    if (!sale || !mayImport.value || !checked.value.length) return;
    const selected = candidates.value.filter((row) => row.id && checked.value.includes(row.id));
    Object.assign(draft.value, {
      salesId: sale.id,
      salesNumber: sale.number,
      salesVersion: sale.version,
      customerId: sale.customerId,
      customerName: sale.customerName,
      dueDate: sale.dueDate,
    });
    draft.value.lines?.push(...selected.map((row) => ({ salesLineId: row.id, skuId: row.skuId, skuLabel: row.skuLabel, quantity: row.quantity })));
    picker.value = false;
  }
  const events = ref<{ operation: string; occurTime: string }[]>([]),
    historyOpen = ref(false);
  async function history() {
    if (!original.value || busy.value) return;
    const ticket = epoch;
    busy.value = true;
    try {
      const { data } = await api.history(original.value.id);
      if (ticket !== epoch || !isCurrentSession(session)) return;
      events.value = data;
      historyOpen.value = true;
    } finally {
      busy.value = false;
    }
  }
  function reset() {
    epoch++;
    visible.value = false;
    busy.value = false;
    collapsed.value = false;
    original.value = undefined;
    draft.value = {};
    picker.value = false;
    historyOpen.value = false;
    events.value = [];
    checked.value = [];
    source.value = undefined;
    choices.value = [];
  }
  async function leave() {
    return !visible.value || !!(await panel.value?.requestClose());
  }
  async function showModal(id?: Id, kind: Kind = 'CUSTOM') {
    if (busy.value || !(await leave()) || !can('query')) return;
    if (!id) {
      const missing = [
        'kind',
        'customerId',
        'dueDate',
        'lines',
        'skuId',
        'quantity',
        ...(kind === 'NOTICE' ? ['salesId', 'salesLineId'] : []),
      ].filter((k) => !writable(k, true));
      if (!view('status')) missing.push('status');
      if (missing.length) return message.warning('请先开通字段权限 ' + missing.map((k) => titles[k]).join('、'));
      if (
        kind === 'NOTICE' &&
        (!can('importSales') || !['number', 'dueDate', 'customerId', 'skuId', 'quantity', 'status', 'lineClosed'].every(sales.view))
      )
        return message.warning('请先开通销售来源字段及明细引入权限');
    }
    const ticket = ++epoch;
    session = captureSession();
    busy.value = true;
    try {
      const doc = id ? (await api.detail(id)).data : undefined;
      if (ticket !== epoch || !isCurrentSession(session)) return;
      original.value = doc;
      draft.value = doc ? structuredClone(doc) : { kind, lines: kind === 'NOTICE' ? [] : [{}] };
      if (doc?.salesId && write('lines')) {
        const sale = (await salesApi.detail(doc.salesId)).data;
        if (ticket !== epoch || !isCurrentSession(session)) return;
        draft.value.salesVersion = sale.version;
      }
      await extra.load(doc?.id, doc?.version, false, doc, editable.value);
      if (ticket !== epoch || !isCurrentSession(session)) return;
      if (!extra.ready.value || extra.problem.value) return message.warning(extra.problem.value || '请刷新页面配置');
      initial.value = draftValue(draft.value);
      visible.value = true;
    } finally {
      if (ticket === epoch) busy.value = false;
    }
  }
  function failed(error: unknown) {
    const e = error as { data?: { code?: number }; response?: { status?: number } };
    if ([30004, 30038].includes(e?.data?.code ?? 0) || (e?.data?.code == null && e?.response?.status !== 403)) {
      message.warning('请求结果未知，请刷新核对后再操作');
      reset();
      emit('reloadList');
    }
  }
  async function save() {
    if (!visible.value || busy.value || !editable.value || !isCurrentSession(session) || !extra.validate()) return;
    const doc = draft.value;
    if (!doc.customerId || !doc.dueDate) return message.warning('请确认客户和交货日期');
    const body = headerBody(doc, write);
    if (write('lines')) {
      if (!doc.lines?.length) return message.warning('请至少选择一条明细');
      if (doc.lines.some((row) => !row.skuId || !row.quantity || numberIssue(row.quantity, 'quantity'))) return message.warning('请核对规格和件数');
      const invalid = rows.missing(doc, original.value, () => write('lines'));
      if (invalid) return message.warning(invalid.message);
      const output = doc.lines.map((row) => lineBody(row, notice.value, write));
      rows.prepare('lines', doc, original.value, output);
      body.lines = output;
    }
    const ticket = epoch;
    busy.value = true;
    try {
      await api.save(extra.attach(body));
      if (ticket !== epoch || !isCurrentSession(session)) return;
      message.success('已保存草稿');
      reset();
      emit('reloadList');
    } catch (error) {
      if (ticket === epoch) failed(error);
    } finally {
      if (ticket === epoch) busy.value = false;
    }
  }
  function confirmAction(op: Action) {
    const doc = original.value,
      ticket = epoch;
    if (!doc || !operations.value.includes(op) || busy.value || dirty.value) return;
    Modal.confirm({
      title: actions[op].title + '当前单据？',
      content: op === 'reverse' ? '将一并作废本通知生成的全部生产草稿。' : undefined,
      async onOk() {
        if (ticket !== epoch || !isCurrentSession(session) || busy.value || dirty.value || !operations.value.includes(op)) return;
        busy.value = true;
        try {
          await api.transition(op, doc);
          if (ticket !== epoch || !isCurrentSession(session)) return;
          message.success('已' + actions[op].title);
          reset();
          emit('reloadList');
        } catch (error) {
          if (ticket === epoch) failed(error);
        } finally {
          if (ticket === epoch) busy.value = false;
        }
      },
    });
  }
  watch([() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap], reset);
  onBeforeUnmount(reset);
  defineExpose({ visible, busy, showModal, leave });
</script>

<style scoped>
  .head {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr));
    gap: 0 16px;
  }
  .head :deep(.ant-picker) {
    width: 100%;
  }
</style>
