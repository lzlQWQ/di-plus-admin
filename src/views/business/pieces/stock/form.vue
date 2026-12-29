<template>
  <RecordPanel
    ref="panel"
    :open="isOpen"
    :busy="busy"
    :navigation="original ? props.navigation : undefined"
    :title="title"
    :draft="draft"
    :change-labels="labels"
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
  import { ref, computed, nextTick, onBeforeUnmount } from 'vue';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import type { Id } from '/@/types/id';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import { useInlineFields } from '/@/components/business/design/inline';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import PartnerSelect from '/@/components/business/partner/reference-select.vue';
  import { pieceApi as api } from '/@/api/business/pieces/stock/stock-api';
  import { cuttingApi } from '/@/api/business/cutting/plan/plan-api';
  import type { Draft, Kind, PieceVO } from '/@/api/business/pieces/stock/stock-model';
  import { resource, labels, display, kinds, listKeys, pieceAccess, required, type Column } from '/@/constants/business/pieces/stock/stock-const';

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
  const title = computed(() => (original.value ? (editable.value ? '修改' : '查看') : '新增') + (kind.value ? kinds[kind.value] : '专账单据'));
  const options = computed(() => tickets.value.map((t) => ({ value: t.id, label: t.number + ' · ' + t.quantity + ' 件' })));
  const warehouseOptions = computed(() => storage.value.map((w) => ({ value: w.warehouseId, label: w.warehouseName })));
  const shown = computed(() =>
    original.value
      ? listKeys.filter(view)
      : listKeys.filter((k) => kind.value && view(k) && (required(kind.value).includes(k) || (k === 'remark' && write('remark', true))))
  );
  const hint = computed(() => {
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
    storage.value = [];
    tickets.value = [];
    searching.value = false;
  }
  async function requestClose() {
    if (!isOpen.value) return true;
    if (busy.value) return false;
    return panel.value?.requestClose() ?? false;
  }
  async function showModal(id?: Id, operation?: Kind, receipt?: PieceVO, line?: Id) {
    if (busy.value || isOpen.value || !can('query')) return;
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
  async function save() {
    if (busy.value || !editable.value || !isOpen.value || !kind.value) return false;
    saving.value = true;
    const session = captureSession(),
      seq = sequence;
    try {
      const row = original.value,
        op = kind.value,
        value = draft.value;
      if (!row) {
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
      if (!row) {
        const data = { ...value, productionLineId: orderLine.value };
        if (!writable('remark')) delete data.remark;
        await api[op](extra.attach(data), config);
      } else if (Object.keys(patch.value).length || extra.dirty.value) {
        await api.update(extra.attach({ ...patch.value, id: row.id, version: row.version }), config);
      } else {
        message.info('没有需要保存的修改');
        return true;
      }
      if (seq !== sequence || !isCurrentSession(session)) return false;
      message.success('专账草稿已保存');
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
    gap: 14px;
  }
</style>
