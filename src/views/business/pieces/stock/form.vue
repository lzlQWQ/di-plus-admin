<template>
  <RecordPanel
    ref="panel"
    :open="isOpen"
    :busy="busy"
    :navigation="original ? props.navigation : undefined"
    :title="title"
    :draft="batch ? { ...draft, receipts } : draft"
    :change-labels="{ ...labels, receipts: '收货工票' }"
    :dirty="dirty"
    :tracking-ready="!loading"
    :save-changes="editable ? save : undefined"
    @close="close"
  >
    <a-spin :spinning="loading">
      <a-alert v-if="failed" type="error" show-icon message="单据或来源加载失败，请关闭后重新打开" />
      <a-form v-else-if="isOpen && !loading" layout="vertical" :model="draft" :disabled="busy" @finish="save">
        <a-alert v-if="orderLine" type="info" show-icon message="由生产订单配码发起。请选择该配码已扫码的工票，保存草稿即预占可用半成品。" />
        <a-alert v-else-if="!original" type="info" show-icon :message="hint" />
        <a-card size="small" title="工票与仓库">
          <a-row :gutter="16">
            <a-col v-for="key in shown" :key="key" :xs="24" :sm="key === 'remark' ? 24 : 12" :md="key === 'remark' ? 24 : 8">
              <a-form-item :name="key" :data-change-field="key" :label="labels[key]" :required="editable && !!kind && required(kind).includes(key)">
                <a-select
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
                <a-select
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
            </a-col>
          </a-row>
        </a-card>
        <a-card v-if="batch" size="small" title="按箱收货" data-change-field="receipts">
          <RecordTable
            ref="receiptTable"
            v-bind="selection.table"
            row-key="ticketId"
            :table-id="TABLE_ID_CONST.BUSINESS.PIECE_STOCK_RECEIPTS"
            :columns="receiptColumns"
            :data-source="receipts"
            :pagination="false"
            :scroll="{ x: 'max-content', y: 'max(230px, 42dvh)' }"
            size="small"
            bordered
          >
            <template #action>
              <!-- 工票加入下方明细后，搜索框保持空选，允许连续扫码。 -->
              <a-select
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
              <a-button danger :disabled="!canEditReceipts || !selection.selected.length" @click="removeTickets">移除所选工票</a-button>
              <a-button v-if="receiptTable?.hasQuery" :disabled="busy" @click="receiptTable.reset()">清除查排</a-button>
              <span>已加入 {{ receipts.length }} / {{ batchLimit }} 张，勾选 {{ selection.selected.length }} 张</span>
            </template>
            <template #bodyCell="{ record, column }">
              <a-input
                v-if="column.dataIndex === 'boxCode'"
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
        <a-button :disabled="busy" @click="requestClose">{{ editable ? '取消' : '关闭' }}</a-button>
        <a-button v-if="editable" data-design-button="保存" type="primary" :loading="saving" :disabled="loading || !extra.ready.value" @click="save"
          >保存</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { ref, computed, nextTick, onBeforeUnmount, shallowRef } from 'vue';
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
  const emit = defineEmits<{ reloadList: [] }>();
  const { can, view, write } = pieceAccess(useUserStore());
  const extra = useInlineFields(resource);
  const panel = ref<InstanceType<typeof RecordPanel>>();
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
  const tickets = ref<Ticket[]>([]),
    storage = ref<PieceVO[]>([]);
  const busy = computed(() => loading.value || saving.value);
  const batch = ref(false);
  const receipts = ref<ReceiptTicket[]>([]);
  const receiptTable = shallowRef<{ hasQuery: boolean; reset(): void }>();
  const receiptColumns = [
    { dataIndex: 'ticketNo', title: '工票', width: 164, configurable: false },
    { dataIndex: 'boxCode', title: '收货箱码 *', width: 164, configurable: false },
    { dataIndex: 'quantity', title: '入库件数 *', width: 140, configurable: false, headerCompare: compareNumber },
  ];
  const editable = computed(
    () =>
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
    () => (original.value ? (editable.value ? '修改' : '查看') : batch.value ? '批量' : '新增') + (kind.value ? kinds[kind.value] : '专账单据')
  );
  const options = computed(() =>
    tickets.value
      .filter((t) => !receipts.value.some((r) => t.id === r.ticketId))
      .map((t) => ({ value: t.id, label: t.number + ' · ' + t.quantity + ' 件' }))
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
    selection.clear();
    selection.locate(undefined);
  }
  function pickTicket() {
    const ticket = tickets.value.find((t) => t.id === draft.value.ticketId);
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
    isOpen.value = false;
    original.value = undefined;
    source.value = undefined;
    kind.value = undefined;
    orderLine.value = undefined;
    draft.value = {};
    batch.value = false;
    receipts.value = [];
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
      Modal.confirm({
        title: `确认收货 ${count} 箱，共 ${total} 件？`,
        content: `本次保存全部 ${receipts.value.length} 张工票，包括筛选后暂时隐藏的行。每张工票生成一张草稿，过账后才计入实存。`,
        okText: '保存草稿',
        cancelText: '继续核对',
        onOk: () => resolve(true),
        onCancel: () => resolve(false),
        afterClose: () => resolve(false),
      });
    });
  }
  async function save() {
    if (busy.value || !editable.value || !isOpen.value || !kind.value) return false;
    saving.value = true;
    const session = captureSession(),
      seq = sequence;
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
        await api[`${op}Batch`](rows, config);
      } else if (!row) {
        const data = { ...value, productionLineId: orderLine.value };
        if (!writable('remark')) delete data.remark;
        if (!writable('boxCode') || !data.boxCode?.trim()) delete data.boxCode;
        await api[op](extra.attach(data), config);
      } else if (Object.keys(patch.value).length || extra.dirty.value) {
        await api.update(extra.attach({ ...patch.value, id: row.id, version: row.version }), config);
      } else {
        message.info('没有需要保存的修改');
        return true;
      }
      if (seq !== sequence || !isCurrentSession(session)) return false;
      message.success(batch.value ? '已生成 ' + receipts.value.length + ' 张入库草稿' : '专账草稿已保存');
      close();
      emit('reloadList');
      return true;
    } catch (error) {
      if (seq !== sequence || !isCurrentSession(session)) return false;
      errorReporter.captureError(error);
      const e = error as { data?: { code?: number }; response?: { status?: number } };
      if (e.data?.code === 30004 || e.data?.code === 30038 || (e.data?.code == null && e.response?.status !== 403)) {
        message.warning('请刷新核对保存结果后再操作');
        close();
        emit('reloadList');
      }
      return false;
    } finally {
      saving.value = false;
    }
  }
  onBeforeUnmount(() => {
    ++sequence;
    ++lookup;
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
