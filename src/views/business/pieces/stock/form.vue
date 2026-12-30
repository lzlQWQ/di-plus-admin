<template>
  <RecordPanel
    ref="panel"
    :open="isOpen"
    :busy="busy"
    :navigation="original && !savedReceipts.length && !saveIssue ? props.navigation : undefined"
    :title="title"
    :draft="tracked"
    :change-labels="{ ...labels, receipts: '收货工票' }"
    :dirty="dirty"
    :tracking-ready="!loading"
    :save-changes="editable ? save : undefined"
    @close="close"
  >
    <a-spin :spinning="loading">
      <a-alert v-if="saveIssue" type="warning" show-icon :message="saveIssue" />
      <a-alert v-else-if="failed" type="error" show-icon message="单据或来源加载失败，请关闭后重新打开" />
      <a-form v-else-if="isOpen && !loading" layout="vertical" :model="draft" :disabled="busy" @finish="save">
        <a-alert v-if="orderLine" type="info" show-icon message="由生产订单配码发起。请选择该配码已扫码的工票，保存草稿即预占可用半成品。" />
        <a-alert v-else-if="!original" type="info" show-icon :message="hint" />
        <a-card size="small" title="工票与仓库">
          <a-row :gutter="16">
            <a-col v-for="key in shown" :key="key" :xs="24" :sm="key === 'remark' ? 24 : 12" :md="key === 'remark' ? 24 : 8">
              <a-form-item :name="key" :data-change-field="key" :label="labels[key]" :required="editable && !!kind && required(kind).includes(key)">
                <PieceSelect
                  :order-visible="mpsVisible()"
                  :enabled="view('ticketId') && writable('ticketId')"
                  v-if="key === 'ticketId' && !original && !source"
                  v-model:value="draft.ticketId"
                  style="width: 100%"
                  show-search
                  allow-clear
                  :filter-option="false"
                  :options="options"
                  :loading="searching"
                  placeholder="扫码或输入工票号"
                  @search="find"
                  @change="pickTicket"
                />
                <PieceSelect
                  warehouse
                  :enabled="view(key) && writable(key)"
                  v-else-if="(key === 'warehouseId' || key === 'targetWarehouseId') && !original && !source"
                  v-model:value="draft[key]"
                  :options="warehouseOptions"
                  show-search
                  allow-clear
                  option-filter-prop="label"
                  placeholder="选择业务仓"
                />
                <PartnerSelect
                  v-else-if="key === 'factoryId' && !original"
                  kind="factory"
                  placeholder="选择委外加工厂"
                  :value="draft.factoryId"
                  @pick="pickFactory"
                />
                <a-input
                  v-else-if="key === 'boxCode' && !original"
                  v-model:value.trim="draft.boxCode"
                  :maxlength="64"
                  allow-clear
                  placeholder="选填，扫码或录入实箱标签"
                  @keydown.enter.prevent
                />
                <a-input-number
                  v-else-if="key === 'quantity' && writable(key)"
                  v-model:value="draft.quantity"
                  style="width: 100%"
                  :min="kind === 'semiAdjust' ? -99999999 : kind === 'semiCount' ? 0 : 1"
                  :max="99999999"
                  :precision="0"
                  placeholder="输入整数件数"
                />
                <a-textarea
                  v-else-if="key === 'remark' && writable(key)"
                  v-model:value="draft.remark"
                  :maxlength="300"
                  :rows="3"
                  :placeholder="kind === 'semiAdjust' ? '请说明调整原因' : '选填'"
                  show-count
                />
                <a-input v-else disabled :value="summary(key)" />
              </a-form-item>
              <ReferenceValues
                v-if="isPieceSource(key) && (key !== 'factoryId' || original)"
                :source="pieceSources[key]"
                :label="labels[key]"
                :id="(original ?? draft)[key]"
                :enabled="view(key)"
              />
              <template v-if="key === 'ticketId' && selectedOrigin">
                <ReferenceValues source="cuttingPlan" label="裁剪计划" :id="selectedOrigin.planId" :enabled="view(key)" />
                <ReferenceValues source="mpsOrder" label="生产制单" :id="selectedOrigin.mpsId" :enabled="view(key) && mpsVisible()" />
              </template>
            </a-col>
          </a-row>
        </a-card>
        <a-card v-if="batch || savedReceipts.length" size="small" :title="batch ? '按箱收货' : '本次收货草稿'" data-change-field="receipts">
          <RecordTable
            @column-visibility="rowAnchors.changed"
            ref="receiptTable"
            v-bind="batch ? selection.table : { customRow: savedRow }"
            row-key="ticketId"
            :table-id="TABLE_ID_CONST.BUSINESS.PIECE_STOCK_RECEIPTS"
            :columns="receiptDisplay"
            :data-source="batch ? receipts : savedReceipts"
            :pagination="false"
            :scroll="{ x: 'max-content', y: 'max(230px, 42dvh)' }"
            size="small"
            bordered
          >
            <template #action>
              <!-- 工票加入下方明细后，搜索框保持空选，允许连续扫码。 -->
              <PieceSelect
                v-if="batch"
                :order-visible="mpsVisible()"
                :enabled="canEditReceipts"
                :value="[]"
                show-search
                :filter-option="false"
                :options="options"
                :loading="searching"
                :disabled="!canEditReceipts || receipts.length >= batchLimit"
                style="width: min(100%, 320px)"
                placeholder="扫码或搜索已扫码工票，选择后加入"
                @search="find"
                @keydown.enter.stop
                @select="addTicket"
              />
              <a-button v-if="batch" danger :disabled="!canEditReceipts || !selection.selected.length" @click="removeTickets">移除所选工票</a-button>
              <a-button v-if="receiptTable?.hasQuery" :disabled="busy" @click="receiptTable.reset()">清除查排</a-button>
              <span v-if="batch">已加入 {{ receipts.length }} / {{ batchLimit }} 张，勾选 {{ selection.selected.length }} 张</span>
              <span v-else>已生成 {{ savedReceipts.length }} 张草稿。选中工票查看该单，保存只更新当前单据。</span>
            </template>
            <template #bodyCell="{ record, column }">
              <span v-if="!batch">{{ record[column.dataIndex] ?? '—' }}</span>
              <a-input
                v-else-if="column.dataIndex === 'boxCode'"
                v-model:value.trim="record.boxCode"
                :disabled="!canEditReceipts"
                :maxlength="64"
                :aria-label="record.ticketNo + ' 收货箱码'"
                placeholder="扫描或填写箱码"
                @keydown.enter.prevent
              />
              <a-input-number
                v-else-if="column.dataIndex === 'quantity'"
                v-model:value="record.quantity"
                :disabled="!canEditReceipts"
                :min="1"
                :max="99999999"
                :precision="0"
                :aria-label="record.ticketNo + ' 入库件数'"
                style="width: 100%"
                @keydown.enter.prevent
              />
            </template>
          </RecordTable>
        </a-card>
        <InlineFields :unsaved="dirty" :disabled="!editable || busy" />
      </a-form>
    </a-spin>
    <template #footer>
      <a-space>
        <a-button :disabled="busy" @click="requestClose">{{ editable && (!original || dirty) ? '取消' : '关闭' }}</a-button>
        <a-button v-if="editable" data-design-button="保存" type="primary" :loading="saving" :disabled="loading || !extra.ready.value || (!!original && !dirty)" @click="save"
          >保存</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { ref, computed, nextTick, onBeforeUnmount, shallowRef, watch } from 'vue';
  import { useSavedDetail } from '/@/components/business/stock/saved-detail';
  import { masterRow } from '/@/components/framework/record-list/master-row';
  import { Modal, message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { compareNumber } from '/@/lib/decimal';
  import type { Id } from '/@/types/id';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { useRecordList, type RecordNavigation } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useInlineFields } from '/@/components/business/design/inline';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import PartnerSelect from '/@/components/business/partner/reference-select.vue';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { useLinkedColumns } from '../../stock/reference-columns';
  import { isPieceSource, pieceSources, ticketLinks, type TicketOrigin } from './references';
  import PieceSelect from './piece-select.vue';
  import { pieceApi as api } from '/@/api/business/pieces/stock/stock-api';
  import { cuttingApi } from '/@/api/business/cutting/plan/plan-api';
  import type { Draft, Kind, PieceVO, ReceiptTicket } from '/@/api/business/pieces/stock/stock-model';
  import {
    batchLimit,
    resource,
    labels,
    display,
    kinds,
    listKeys,
    pieceAccess,
    required,
    type Column,
  } from '/@/constants/business/pieces/stock/stock-const';

  import type { CuttingTicket as Ticket } from '/@/api/business/cutting/plan/plan-model';

  const props = defineProps<{ navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [id?: Id] }>();
  const user = useUserStore();
  const { can, view, write } = pieceAccess(user);
  const extra = useInlineFields(resource);
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const { saveIssue, blockSave, readSaved } = useSavedDetail(panel);
  const isOpen = ref(false),
    loading = ref(false),
    saving = ref(false),
    failed = ref(false),
    searching = ref(false);
  const original = ref<PieceVO>(),
    source = ref<PieceVO>(),
    draft = ref<Draft>({}),
    kind = ref<Kind>(),
    orderLine = ref<Id>();
  const tickets = ref<(Ticket & TicketOrigin)[]>([]),
    storage = ref<PieceVO[]>([]);
  const busy = computed(() => loading.value || saving.value);
  const batch = ref(false);
  const receipts = ref<ReceiptTicket[]>([]);
  const savedReceipts = ref<PieceVO[]>([]);
  const tracked = computed(() => ({ ...draft.value, ...(batch.value ? { receipts: receipts.value } : {}), extensions: extra.design.values.value }));
  const receiptTable = shallowRef<{ hasQuery: boolean; reset(): void }>();
  const receiptColumns = [
    { dataIndex: 'ticketNo', title: '工票', width: 164, configurable: false },
    { dataIndex: 'boxCode', title: '收货箱码 *', width: 164, configurable: false },
    { dataIndex: 'quantity', title: '入库件数 *', width: 140, configurable: false, headerCompare: compareNumber },
  ];
  const savedColumns = computed(() => [
    ...(view('number') ? [{ dataIndex: 'number', title: '单号', width: 190 }] : []),
    ...receiptColumns.filter(column => view(column.dataIndex === 'ticketNo' ? 'ticketId' : column.dataIndex))
      .map(column => ({ ...column, title: column.title.replace(' *', '') })),
  ]);
  // 搜索下一批工票时仍保留已选真实来源。此映射独立于草稿、脏检查和批量收货载荷。
  const origins = ref(new Map<Id, TicketOrigin>());
  const mpsVisible = () => user.canViewField('cuttingPlan', 'mpsLineId');
  const selectedOrigin = computed(() => {
    if (original.value) return original.value.ticketId ? original.value : undefined;
    if (source.value) return source.value.ticketId ? source.value : undefined;
    return draft.value.ticketId ? origins.value.get(draft.value.ticketId) : undefined;
  });
  const rowAnchors = useReferenceAnchors();
  const receiptDisplay = useLinkedColumns<ReceiptTicket | PieceVO>(
    () => batch.value ? receipts.value : savedReceipts.value,
    () => batch.value ? receiptColumns : savedColumns.value,
    () => isOpen.value && !failed.value && !loading.value && !saveIssue.value && view('ticketId') &&
      rowAnchors.visible('ticketNo') && (batch.value || !!savedReceipts.value.length),
    ticketLinks('ticketNo', row => {
      if (!row.ticketId) return;
      return 'id' in row ? row : origins.value.get(row.ticketId);
    }, mpsVisible),
    'detail'
  );
  const editable = computed(
    () =>
      !saveIssue.value &&
      !failed.value &&
      !loading.value &&
      !!kind.value &&
      view('status') &&
      view('kind') &&
      (original.value ? original.value.status === 'DRAFT' && can('update') : can(kind.value))
  );
  const writable = (key: Column) => editable.value && write(key, !original.value);
  const canEditReceipts = computed(() =>
    batch.value && !busy.value && !!kind.value && writable('boxCode') && required(kind.value).every(writable)
  );
  const selection = useRecordList<ReceiptTicket>(() => receipts.value, { key: (row) => row.ticketId, disabled: () => !canEditReceipts.value });
  const title = computed(
    () => (saveIssue.value ? '核对保存结果 · ' : original.value ? (editable.value ? '修改' : '查看') : batch.value ? '批量' : '新增') + (kind.value ? kinds[kind.value] : '专账单据')
  );
  const options = computed(() =>
    tickets.value
      .filter((t) => !receipts.value.some((r) => t.id === r.ticketId))
      .map((t) => ({ value: t.id, label: t.number + ' · ' + t.quantity + ' 件', planId: t.planId,
        mpsId: mpsVisible() ? t.mpsId : undefined }))
  );
  const warehouseOptions = computed(() => storage.value.map((w) => ({ value: w.warehouseId, label: w.warehouseName })));
  const shown = computed(() =>
    listKeys.filter((k) => {
      if (!view(k)) return false;
      if (original.value) return k !== 'boxCode' || !!original.value.boxCode;
      if (k === 'remark') return write(k, true);
      if (batch.value) return k === 'warehouseId';
      if (k === 'boxCode') return (kind.value === 'cutIn' || kind.value === 'semiIn') && write(k, true);
      return !!kind.value && required(kind.value).includes(k);
    })
  );
  const hint = computed(() => {
    if (batch.value) return '选择同一收货仓，逐票核对箱码和实收件数。同一箱可以有多张工票，备注和自定义字段应用于全部草稿。';
    if (kind.value === 'semiCount') return '填写实盘件数。保存后仓库有新流水须重新盘点。';
    if (kind.value === 'semiAdjust') return '增加填正数，减少填负数。请说明调整原因。';
    if (kind.value === 'cutReturn') return '按原裁片入库单红冲退仓，填写正数件数。';
    return '工票与仓库保存后不能修改。出库和调拨草稿预占可用量，过账后记入库存。';
  });
  const patch = computed(() => {
    const body: Draft = {};
    if (writable('quantity') && draft.value.quantity !== original.value?.quantity) body.quantity = draft.value.quantity;
    if (writable('remark') && draft.value.remark !== original.value?.remark) body.remark = draft.value.remark;
    return body;
  });
  const dirty = computed(
    () =>
      editable.value &&
      (extra.dirty.value ||
        receipts.value.length > 0 ||
        !!draft.value.boxCode ||
        Object.keys(patch.value).length > 0 ||
        (!original.value &&
          !source.value &&
          !!(draft.value.ticketId || draft.value.warehouseId || draft.value.targetWarehouseId || draft.value.factoryId)))
  );
  let sequence = 0,
    lookup = 0;
  let confirming: ReturnType<typeof Modal.confirm> | undefined;
  function summary(key: Column) {
    if (!original.value && source.value && key === 'sourceId') return source.value.number;
    return display(original.value || source.value || {}, key);
  }
  function pickFactory(row?: { id: Id }) {
    draft.value.factoryId = row?.id;
  }
  function addTicket(ticketId: Id) {
    if (!canEditReceipts.value || receipts.value.length >= batchLimit) return;
    const ticket = tickets.value.find((row) => row.id === ticketId);
    if (!ticket || receipts.value.some((row) => row.ticketId === ticketId)) return;
    receiptTable.value?.reset();
    origins.value.set(ticket.id, { planId: ticket.planId, mpsId: ticket.mpsId });
    receipts.value.push({
      ticketId,
      ticketVersion: ticket.version,
      ticketNo: ticket.number,
      boxCode: '',
      quantity: /^[1-9]\d{0,7}$/.test(ticket.quantity) ? parseInt(ticket.quantity, 10) : undefined,
    });
    void find();
  }
  function removeTickets() {
    if (!canEditReceipts.value || !selection.selected.length) return;
    const ids = new Set(selection.selected.map((row) => row.ticketId));
    receipts.value = receipts.value.filter((row) => !ids.has(row.ticketId));
    ids.forEach(id => origins.value.delete(id));
    selection.clear();
    selection.locate(undefined);
  }
  function pickTicket() {
    const ticket = tickets.value.find((t) => t.id === draft.value.ticketId);
    origins.value.clear();
    if (ticket) origins.value.set(ticket.id, { planId: ticket.planId, mpsId: ticket.mpsId });
    draft.value.ticketVersion = ticket?.version;
  }
  async function find(keyword = '') {
    if (!view('ticketId') || !write('ticketId', true) || original.value) return;
    const token = ++lookup,
      session = captureSession();
    searching.value = true;
    try {
      const { data } = await cuttingApi.tickets(keyword);
      if (token !== lookup || !isCurrentSession(session)) return;
      tickets.value = data;
      if (source.value) {
        const ticket = data.find((t) => t.id === source.value?.ticketId);
        if (!ticket) throw new Error('原单工票不可用');
        draft.value.ticketVersion = ticket.version;
      }
    } catch (error) {
      if (token !== lookup || !isCurrentSession(session)) return;
      tickets.value = [];
      if (source.value) failed.value = true;
      errorReporter.captureError(error);
    } finally {
      if (token === lookup) searching.value = false;
    }
  }
  function close() {
    ++sequence;
    ++lookup;
    confirming?.destroy();
    confirming = undefined;
    isOpen.value = false;
    loading.value = false;
    saving.value = false;
    saveIssue.value = '';
    original.value = undefined;
    source.value = undefined;
    kind.value = undefined;
    orderLine.value = undefined;
    draft.value = {};
    batch.value = false;
    receipts.value = [];
    savedReceipts.value = [];
    origins.value.clear();
    selection.clear();
    selection.locate(undefined);
    storage.value = [];
    tickets.value = [];
    searching.value = false;
  }
  async function requestClose() {
    if (!isOpen.value) return true;
    if (busy.value) return false;
    return panel.value?.requestClose() ?? false;
  }
  async function showModal(id?: Id, operation?: Kind, receipt?: PieceVO, line?: Id, byBox = false) {
    if (busy.value || isOpen.value || !can('query')) return;
    if (byBox && (id || receipt || line || (operation !== 'cutIn' && operation !== 'semiIn') || !write('boxCode', true))) return;
    if (!id) {
      if (!operation || !can(operation)) return;
      const missing = required(operation).filter((k) => !write(k, true));
      if (!view('kind')) missing.push('kind');
      if (!view('status')) missing.push('status');
      if (missing.length) {
        message.warning('请核对以下字段的查看或新增权限：' + missing.map((k) => labels[k]).join('、'));
        return;
      }
      if (
        operation === 'cutReturn' &&
        (!receipt?.ticketId || !receipt.warehouseId || !receipt.number || receipt.status !== 'POSTED' || receipt.kind !== 'cutIn')
      )
        return;
    }
    const seq = ++sequence,
      session = captureSession();
    const valid = () => seq === sequence && isCurrentSession(session);
    isOpen.value = true;
    failed.value = false;
    loading.value = true;
    try {
      const row = id ? (await api.detail(id)).data : undefined;
      if (!valid()) return;
      if (id && (!row || row.id !== id || row.version == null)) throw new Error('专账版本不可用');
      batch.value = byBox;
      original.value = row;
      source.value = receipt;
      kind.value = row?.kind || operation;
      orderLine.value = line;
      draft.value = row
        ? { quantity: row.quantity, remark: row.remark }
        : receipt
        ? { sourceId: receipt.id, ticketId: receipt.ticketId, warehouseId: receipt.warehouseId }
        : {};
      await extra.load(row?.id, row?.version, false, row, row ? row.status === 'DRAFT' && can('update') : !!operation && can(operation));
      if (!valid()) return;
      if (!extra.ready.value || extra.problem.value) {
        failed.value = true;
        return;
      }
      if (!row && operation) {
        const [data] = await Promise.all([receipt ? undefined : api.warehouses(operation.startsWith('semi')), find(receipt?.ticketNo)]);
        if (!valid()) return;
        storage.value = data?.data ?? [];
      }
      loading.value = false;
      await nextTick();
      if (valid()) panel.value?.resetChanges();
    } catch (error) {
      if (valid()) {
        failed.value = true;
        errorReporter.captureError(error);
      }
    } finally {
      if (seq === sequence) loading.value = false;
    }
  }
  function confirmReceipts() {
    const count = new Set(receipts.value.map((row) => row.boxCode.trim())).size;
    const total = receipts.value.reduce((sum, row) => sum + (row.quantity || 0), 0);
    return new Promise<boolean>((resolve) => {
      const generation = sequence;
      confirming = Modal.confirm({
        title: `确认收货 ${count} 箱，共 ${total} 件？`,
        content: `本次保存全部 ${receipts.value.length} 张工票，包括筛选后暂时隐藏的行。每张工票生成一张草稿，过账后才计入实存。`,
        okText: '保存草稿',
        cancelText: '继续核对',
        onOk: () => resolve(true),
        onCancel: () => resolve(false),
        afterClose: () => {
          if (generation === sequence) confirming = undefined;
          resolve(false);
        },
      });
    });
  }
  async function applyReceipt(row: PieceVO, current: () => boolean, afterSave = false) {
    const canEdit = row.status === 'DRAFT' && !!row.kind && view('status') && view('kind') && can('update');
    await extra.load(row.id, row.version, false, row, canEdit, afterSave);
    if (!current() || !can('query') || !extra.ready.value || extra.problem.value) return false;
    ++lookup;
    searching.value = false;
    source.value = undefined;
    orderLine.value = undefined;
    original.value = row;
    kind.value = row.kind;
    draft.value = { quantity: row.quantity, remark: row.remark };
    tickets.value = [];
    storage.value = [];
    batch.value = false;
    receipts.value = [];
    origins.value.clear();
    savedReceipts.value = savedReceipts.value.map(item => item.id === row.id ? row : item);
    return true;
  }
  function savedRow(row: PieceVO, index: number) {
    const active = row.id === original.value?.id;
    return {
      ...masterRow(active, index === 0, () => { void selectReceipt(row); }),
      'aria-current': active,
      class: index % 2 ? 'record-row record-row-even' : 'record-row',
    };
  }
  async function selectReceipt(row: PieceVO) {
    if (busy.value || !can('query') || !isOpen.value || row.id === original.value?.id ||
      !savedReceipts.value.some(item => item.id === row.id && item.ticketId === row.ticketId)) return;
    if (dirty.value) return message.warning('请先保存当前工票的修改，再切换单据');
    const session = captureSession(), token = sequence;
    const current = () => token === sequence && isOpen.value && isCurrentSession(session);
    const restore = panel.value?.captureScroll?.();
    saving.value = true;
    try {
      const { data } = await api.detail(row.id);
      if (!current()) return;
      if (!data || data.id !== row.id || data.ticketId !== row.ticketId || data.version == null || data.version < row.version ||
        !(await applyReceipt(data, current))) {
        if (current()) failed.value = true;
        return;
      }
      await nextTick();
      if (!current()) return;
      panel.value?.resetChanges();
      await restore?.();
    } catch (error) {
      if (current()) {
        failed.value = true;
        errorReporter.captureError(error);
      }
    } finally {
      if (token === sequence) saving.value = false;
    }
  }
  async function readReceipts(ids: Id[], current: () => boolean) {
    if (!Array.isArray(ids) || ids.length !== receipts.value.length || new Set(ids).size !== ids.length ||
      ids.some(id => typeof id !== 'string' || !id.trim()) || !view('ticketId')) return;
    const byTicket = new Map<Id, PieceVO>();
    // 一张工票一张单。以回读的工票主键关联，不依赖提交、排序或后台加锁的顺序。
    for (let start = 0; start < ids.length; start += 4) {
      if (!current() || !can('query')) return;
      const part = ids.slice(start, start + 4);
      const fresh = await Promise.all(part.map(id => api.detail(id)));
      for (const [offset, { data }] of fresh.entries()) {
        if (!data || data.id !== part[offset] || !data.ticketId || data.kind !== kind.value || !Number.isSafeInteger(data.version) ||
          data.version < 0 || byTicket.has(data.ticketId)) return;
        byTicket.set(data.ticketId, data);
      }
    }
    if (!current() || !receipts.value.every(row => byTicket.has(row.ticketId))) return;
    return receipts.value.map(row => byTicket.get(row.ticketId)!);
  }
  async function save() {
    if (busy.value || !editable.value || !isOpen.value || !kind.value) return false;
    saving.value = true;
    const session = captureSession(),
      seq = sequence;
    const current = () => seq === sequence && isOpen.value && isCurrentSession(session);
    let committed = false;
    try {
      const row = original.value,
        op = kind.value,
        value = draft.value;
      if (batch.value) {
        if (!value.warehouseId || !receipts.value.length || !write('boxCode', true) || required(op).some((key) => !write(key, true))) {
          message.warning('请选择收货仓和工票，并核对收货权限');
          return false;
        }
        const invalid = receipts.value.find((r) => !r.boxCode?.trim() || !r.quantity || r.quantity < 1 || !Number.isInteger(r.quantity));
        if (invalid) {
          receiptTable.value?.reset();
          message.warning('请核对工票 ' + invalid.ticketNo + ' 的箱码和入库件数');
          return false;
        }
      } else if (!row) {
        const missing = required(op).filter((k) => !write(k, true) || value[k as keyof Draft] == null);
        if (missing.length || value.ticketVersion == null) {
          message.warning('请补全工票和必填信息');
          return false;
        }
        if (value.warehouseId === value.targetWarehouseId) {
          message.warning('请选择不同的调入仓');
          return false;
        }
      }
      if (
        !batch.value &&
        writable('quantity') &&
        (value.quantity == null ||
          !Number.isInteger(value.quantity) ||
          (op === 'semiCount' ? value.quantity < 0 : op === 'semiAdjust' ? value.quantity === 0 : value.quantity <= 0))
      ) {
        message.warning('件数无效，请核对业务方向');
        return false;
      }
      if (op === 'semiAdjust' && writable('remark') && !value.remark?.trim()) {
        message.warning('请填写调整原因');
        return false;
      }
      if (!extra.validate()) return false;
      const config = extra.design.actionConfig();
      const restore = panel.value?.captureScroll?.();
      const count = receipts.value.length;
      let savedId: Id | undefined;
      let group: PieceVO[] | undefined;
      let active: PieceVO | undefined;
      if (batch.value) {
        if (op !== 'cutIn' && op !== 'semiIn') return false;
        if (!(await confirmReceipts()) || seq !== sequence || !isCurrentSession(session) || !can(op) || !write('boxCode', true)) return false;
        const rows = receipts.value.map(({ ticketId, ticketVersion, boxCode, quantity }) =>
          extra.attach({
            ticketId,
            ticketVersion,
            boxCode: boxCode.trim(),
            quantity,
            warehouseId: value.warehouseId,
            remark: writable('remark') ? value.remark : undefined,
          })
        );
        if (!current() || !editable.value || required(op).some(key => !write(key, true))) return false;
        const selectedTicket = selection.current?.ticketId ?? selection.single?.ticketId ?? receipts.value[0].ticketId;
        const saved = await api[`${op}Batch`](rows, config);
        committed = true;
        if (!current()) return false;
        group = await readReceipts(saved?.data, current);
        active = group?.find(item => item.ticketId === selectedTicket);
        savedId = active?.id;
      } else if (!row) {
        const data = { ...value, productionLineId: orderLine.value };
        if (!writable('remark')) delete data.remark;
        if (!writable('boxCode') || !data.boxCode?.trim()) delete data.boxCode;
        savedId = (await api[op](extra.attach(data), config))?.data;
      } else if (Object.keys(patch.value).length || extra.dirty.value) {
        savedId = (await api.update(extra.attach({ ...patch.value, id: row.id, version: row.version }), config))?.data;
      } else {
        message.info('没有需要保存的修改');
        return true;
      }
      committed = true;
      const ok = await readSaved({
        id: savedId,
        previous: row,
        current,
        canRead: () => can('query'),
        read: async (id) => active ? { data: active } : api.detail(id),
        restore,
        apply: async (detail) => {
          if (group) savedReceipts.value = group;
          return applyReceipt(detail, current, true);
        },
        success: count ? '已生成 ' + count + ' 张入库草稿' : '专账草稿已保存',
      });
      if (current()) emit('reloadList', ok ? savedId : undefined);
      return ok;
    } catch (error) {
      if (seq !== sequence || !isCurrentSession(session)) return false;
      errorReporter.captureError(error);
      const e = error as { data?: { code?: number }; response?: { status?: number } };
      if (committed || e?.data?.code === 30004 || e?.data?.code === 30038 || (e?.data?.code == null && e?.response?.status !== 403)) {
        if (committed) blockSave();
        else blockSave('保存结果尚未确认，请关闭后从列表核对，勿重复提交。');
        emit('reloadList');
      }
      return false;
    } finally {
      if (seq === sequence) saving.value = false;
    }
  }
  watch([() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, () => can('query')], close);
  onBeforeUnmount(() => {
    ++sequence;
    ++lookup;
    confirming?.destroy();
  });
  defineExpose({ showModal, requestClose, isOpen, busy, dirty });
</script>
<style scoped>
  .ant-form {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 14px;
  }
</style>
