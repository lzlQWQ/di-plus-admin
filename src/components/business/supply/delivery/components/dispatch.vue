<template>
  <RecordPanel
    :open="active"
    :title="deliveryActionsText[action]"
    :draft="draft"
    :dirty="dirty"
    :tracking-ready="!!record && !loading"
    :busy="busy"
    :save-changes="save"
    :save-label="deliveryActionsText[action]"
    @close="close"
  >
    <a-spin v-if="loading" />
    <a-form v-else-if="record" layout="vertical" :model="draft" :disabled="busy">
      <a-descriptions size="small" bordered :column="1">
        <a-descriptions-item label="送货单号">{{ record.number }}</a-descriptions-item>
        <a-descriptions-item label="原批次">{{ record.batch }}</a-descriptions-item>
        <a-descriptions-item label="送货数量">{{ displayDecimal(record.quantity) }}</a-descriptions-item>
        <a-descriptions-item v-if="view('deliveryBarcode') && record.deliveryBarcode" label="原条码">{{ record.deliveryBarcode }}</a-descriptions-item>
        <a-descriptions-item v-if="byLot" label="签收状态">{{ record.signed }}</a-descriptions-item>
      </a-descriptions>
      <template v-if="action === 'split'">
        <a-alert show-icon message="原卷保留条码，拆出部分生成新送货草稿和条码。赠量、毛重和净重按数量分摊。" />
        <a-form-item required label="拆出数量">
          <DecimalNumber v-model:value="draft.quantity" :min="0" />
        </a-form-item>
        <a-form-item required label="新批次"><a-input v-model:value.trim="draft.batch" :maxlength="200" /></a-form-item>
        <a-form-item v-if="write('rollNumber')" label="新卷号">
          <a-input v-model:value.trim="draft.rollNumber" :maxlength="64" />
        </a-form-item>
        <InlineFields :disabled="busy" :unsaved="dirty" />
      </template>
      <a-alert
        v-else-if="byLot && !lots.length"
        show-icon
        :message="action === 'sign' ? '暂无可签收批次。请核对入库是否已过账、批次是否已签收以及仓库权限。' : '暂无可撤签批次。请刷新核对签收记录及仓库权限。'"
      />
      <template v-else-if="byLot">
        <a-alert
          show-icon
          :type="action === 'unsign' ? 'warning' : 'info'"
          :message="action === 'unsign'
            ? '仅撤销所选入库单的签收，同时作废该次签收生成且未经修改的草稿。已修改、审核或过账的单据请先单独处理。'
            : '每次签收一张入库单。分批到货时可分别签收。调拨和加工领料只占用所选批次，生成草稿后还需审核和过账。'"
        />
        <a-form-item name="inboundId" :label="action === 'sign' ? '待签收入库单 · 批次 · 数量' : '待撤签入库单 · 批次 · 数量'" required>
          <a-select
            v-model:value="draft.inboundId"
            :options="lots"
            show-search
            option-filter-prop="label"
            :placeholder="action === 'sign' ? '选择本次签收的入库单' : '选择要撤销签收的入库单'"
            @change="clearDestination"
          />
        </a-form-item>
      </template>
      <a-alert v-else show-icon message="确认给当前送货卷匹生成唯一条码？生成后不能换码。" />
      <template v-if="action === 'sign' && lots.length">
        <a-form-item label="签收处理">
          <a-radio-group v-model:value="mode" @change="clearDestination">
            <a-radio value="sign">只签收</a-radio>
            <a-radio v-if="mayTransfer" value="transfer">按公司配置调拨</a-radio>
            <a-radio v-if="mayIssue" value="issue">代工直送发料</a-radio>
          </a-radio-group>
        </a-form-item>
        <a-form-item v-for="field in destinations" :key="field" :name="field" :label="labels[field]" required>
          <a-select
            v-model:value="draft[field]"
            :disabled="busy || (field === 'processLineId' && !draft.processId) || (field === 'targetBinId' && !draft.targetWarehouseId)"
            :options="choices[field]"
            :loading="pending[field]"
            :filter-option="false"
            show-search
            allow-clear
            @dropdown-visible-change="(open: boolean) => open && lookup(field)"
            @search="(text: string) => lookup(field, text)"
            @change="resetChild(field)"
          />
        </a-form-item>
      </template>
    </a-form>
    <template #footer="{ close: leave }">
      <a-space wrap>
        <a-button :disabled="busy" @click="leave">取消</a-button>
        <a-button type="primary" :loading="busy" :disabled="loading || (byLot && !selectedLot)" @click="save">
          {{ byLot ? (action === 'sign' ? '确认签收' : '确认撤签') : '确定' }}
        </a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import Decimal from 'decimal.js';
  import { supplyApi, type SupplyRow, type SupplyOption } from '/@/api/business/supply/supply-api';
  import { deliveryAccess, deliveryActionsText, type DeliveryAction, type DeliveryKind } from '/@/api/business/supply/delivery-model';
  import { cooperationApi } from '/@/api/business/cooperation/cooperation-api';
  import { stockApi } from '/@/api/business/stock/stock-api';
  import { useInlineFields } from '/@/components/business/design/inline';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { displayDecimal } from '/@/lib/decimal';

  const props = defineProps<{ kind: DeliveryKind }>();
  const emit = defineEmits<{ reloadList: [] }>();
  const { can, user, write, resource, view, canAct } = deliveryAccess(props.kind);
  const api = supplyApi(props.kind);
  const extra = useInlineFields(resource);
  const issue = props.kind === 'FabricDelivery' ? 'fabricissue' : 'accessoryissue';
  const mayTransfer = computed(() => ['query', 'add'].every((op) => user.hasPermission('stock:transfer:' + op)));
  const mayIssue = computed(() => can('dispatch') && ['query', 'add', 'transfer'].every((op) => user.hasPermission('cooperation:' + issue + ':' + op)));
  const active = ref(false);
  const busy = ref(false);
  const loading = ref(false);
  const action = ref<DeliveryAction>('barcode');
  const record = ref<SupplyRow>();
  const mode = ref<'sign' | 'transfer' | 'issue'>('sign');
  const draft = ref<Record<string, string>>({});
  const labels = { targetWarehouseId: '调入仓库', targetBinId: '调入库位', processId: '物料加工单', processLineId: '加工原料行' };
  type Field = keyof typeof labels;
  const destinations = computed<Field[]>(() => mode.value === 'transfer' ? ['targetWarehouseId', 'targetBinId']
    : mode.value === 'issue' ? ['processId', 'processLineId'] : []);
  const lots = ref<SupplyOption[]>([]);
  const byLot = computed(() => action.value === 'sign' || action.value === 'unsign');
  const selectedLot = computed(() => lots.value.some((lot) => lot.value === draft.value.inboundId));
  const choices = reactive<Partial<Record<Field, SupplyOption[]>>>({});
  const pending = reactive<Partial<Record<Field, boolean>>>({});
  const dirty = computed(() => Object.values(draft.value).some(Boolean) || (action.value === 'split' && extra.dirty.value));
  let revision = 0;
  const requests: Partial<Record<Field, number>> = {};
  function clearDestination() {
    for (const field of Object.keys(labels) as Field[]) {
      delete draft.value[field];
      choices[field] = [];
      requests[field] = undefined;
      pending[field] = false;
    }
  }
  function resetChild(field: Field) {
    const child = field === 'targetWarehouseId' ? 'targetBinId' : field === 'processId' ? 'processLineId' : undefined;
    if (!child) return;
    delete draft.value[child];
    choices[child] = [];
    pending[child] = false;
    requests[child] = undefined;
  }
  let request = 0;
  async function lookup(field: Field, keyword = '') {
    const token = ++request;
    const session = captureSession();
    requests[field] = token;
    pending[field] = true;
    try {
      const result = field === 'processId' || field === 'processLineId'
        ? await cooperationApi(issue).options(field === 'processId' ? 'sourceId' : 'sourceLineId', keyword,
            field === 'processLineId' ? draft.value.processId : undefined)
        : await stockApi('transfer').options(field, keyword, undefined, field === 'targetBinId' ? draft.value.targetWarehouseId : undefined);
      if (token === requests[field] && isCurrentSession(session)) choices[field] = result.data;
    } catch (error) {
      if (token === requests[field]) errorReporter.captureError(error);
    } finally {
      if (token === requests[field]) pending[field] = false;
    }
  }
  function close() {
    ++revision;
    clearDestination();
    draft.value = {};
    active.value = busy.value = loading.value = false;
    record.value = undefined;
    lots.value = [];
  }
  watch(() => user.permissionVersion, close);
  onBeforeUnmount(close);
  async function show(operation: DeliveryAction, row: SupplyRow) {
    if (active.value || !canAct(operation, row)) return;
    const id = ++revision;
    const session = captureSession();
    active.value = loading.value = true;
    action.value = operation;
    mode.value = 'sign';
    try {
      if (operation === 'split') await extra.load();
      const result = operation === 'sign' ? await api.deliveryLots(row.id)
        : operation === 'unsign' ? await api.deliverySignatures(row.id) : undefined;
      if (id !== revision) return;
      if (!isCurrentSession(session) || !canAct(operation, row)) return close();
      record.value = row;
      lots.value = result?.data ?? [];
    } catch (error) {
      if (id !== revision) return;
      errorReporter.captureError(error);
      close();
    } finally {
      if (id === revision) loading.value = false;
    }
  }
  async function save() {
    if (loading.value || busy.value || !record.value || !canAct(action.value, record.value)) return;
    if (byLot.value && !selectedLot.value) return void message.warning('请选择本次操作的入库单');
    busy.value = true;
    const id = revision;
    const session = captureSession();
    const target = { id: record.value.id, version: record.value.version };
    const data = draft.value;
    try {
      if (action.value === 'split') {
        if (!data.batch || !data.quantity || !new Decimal(data.quantity).gt(0)
          || new Decimal(data.quantity).gte(record.value.quantity as string)) return void message.warning('请核对新批次和拆出数量');
        if (!extra.validate()) return;
        await api.splitDelivery(extra.attach({ ...target, quantity: data.quantity, batch: data.batch, rollNumber: data.rollNumber }));
      } else if (action.value === 'sign') {
        if (!data.inboundId || destinations.value.some((field) => !data[field])) return void message.warning('请选择入库批次并补齐签收去向');
        await api.signDelivery({ ...target, inboundId: data.inboundId, targetWarehouseId: data.targetWarehouseId,
          targetBinId: data.targetBinId, processId: data.processId, processLineId: data.processLineId });
      } else if (action.value === 'barcode') await api.createDeliveryBarcode(target);
      else await api.cancelDeliverySignature({ ...target, inboundId: data.inboundId });
      if (revision !== id || !isCurrentSession(session)) return;
      message.success(deliveryActionsText[action.value] + '成功');
      close();
      emit('reloadList');
    } catch (error) {
      if (revision !== id || !isCurrentSession(session)) return;
      errorReporter.captureError(error);
      const failure = error as { data?: { code?: number }; response?: { status?: number } };
      const code = failure?.data?.code;
      if (byLot.value && (code === 30004 || code === 30038 || (code == null && failure?.response?.status !== 403))) {
        close();
        emit('reloadList');
      }
    } finally {
      if (revision === id) busy.value = false;
    }
  }
  defineExpose({ active, show });
</script>
<style scoped>
  .ant-form { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--record-section-gap, 16px); }
  .ant-form-item { margin-bottom: 0; }
  .ant-select, .ant-input-number { width: 100%; }
</style>
