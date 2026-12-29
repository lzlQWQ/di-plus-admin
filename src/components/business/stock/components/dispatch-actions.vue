<template>
  <a-dropdown v-if="available.length" :disabled="disabled || saving" :trigger="['click']">
    <a-button :loading="saving">{{ kind === 'allocate' ? '发货与调拨' : '出库复核' }} <DownOutlined /></a-button>
    <template #overlay>
      <a-menu>
        <a-menu-item v-for="op in available" :key="op" :disabled="!eligible(op)" @click="open(op)">{{ dispatchLabels[op] }}</a-menu-item>
      </a-menu>
    </template>
  </a-dropdown>
  <a-modal
    v-if="selected"
    :open="true"
    :title="dispatchLabels[selected]"
    :mask-closable="false"
    :closable="!saving"
    :keyboard="!saving"
    @cancel="cancel"
  >
    <p>已选 {{ targets.length }} 张{{ kind === 'allocate' ? '配货单' : '销售出库单' }}。任一单据校验失败时，整批取消。</p>
    <a-form layout="vertical">
      <template v-if="selected === 'pack'">
        <a-form-item label="每箱件数" required>
          <a-input-number v-model:value="capacity" :min="1" :max="2147483647" :precision="0" />
        </a-form-item>
        <p>按款号和颜色先装满箱，再将不足整箱的余件合并装入尾包。每箱生成一张出库草稿，最多 100 箱。</p>
      </template>
      <template v-else-if="selected === 'relocate'">
        <a-form-item label="调入仓库" required>
          <EntryField kind="transfer" field="targetWarehouseId" label="调入仓库" :row="target" @change="changeWarehouse" />
        </a-form-item>
        <a-form-item v-if="canWrite('transfer', 'targetBinId', true)" label="指定目标库位">
          <EntryField kind="transfer" field="targetBinId" label="目标库位" :row="target" :warehouse="target.targetWarehouseId" @change="changeBin" />
        </a-form-item>
        <p>关闭原配货余量并生成调拨草稿。未指定库位时，按原库位名称匹配调入仓的启用库位。原批次没有库位时留空。</p>
      </template>
      <p v-else-if="selected === 'ship'">每张配货单按未转余量生成一张销售出库草稿。新单仍需审核、过账。</p>
      <p v-else>确认对所选单据执行“{{ dispatchLabels[selected] }}”？本次操作不改变库存数量。</p>
    </a-form>
    <template #footer>
      <a-space class="actions">
        <a-button :disabled="saving" @click="cancel">取消</a-button>
        <a-button type="primary" :loading="saving" :disabled="!ready" @click="submit">确定</a-button>
      </a-space>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { DownOutlined } from '@ant-design/icons-vue';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { canWrite, dispatchLabels, dispatchStock, type DispatchAction, type DispatchInput, type DocumentRow, type Option } from '/@/api/business/stock/stock-api';
  import { canDispatch, dispatchEligible } from '/@/components/business/stock/document-permissions';
  import EntryField from '/@/components/business/stock/components/entry-field.vue';

  const props = defineProps<{ kind: 'allocate' | 'sale'; rows: DocumentRow[]; disabled: boolean }>();
  const emit = defineEmits<{ saved: [] }>();
  const selected = ref<DispatchAction>();
  const targets = ref<DispatchInput['documents']>([]);
  const capacity = ref<number>();
  const target = ref<Pick<DispatchInput, 'targetWarehouseId' | 'targetBinId'> & { targetWarehouseName?: string; targetBinName?: string }>({});
  const saving = ref(false);
  const available = computed(() => (Object.keys(dispatchLabels) as DispatchAction[]).filter((op) => canDispatch(props.kind, op)));
  let session: ReturnType<typeof captureSession>;

  function eligible(op: DispatchAction) {
    return !props.disabled && props.rows.length > 0 && props.rows.length <= 50 && props.rows.every((row) => dispatchEligible(op, row));
  }
  function open(op: DispatchAction) {
    if (saving.value || !eligible(op) || !available.value.includes(op)) return;
    session = captureSession();
    targets.value = props.rows.map(({ id, version }) => ({ id: id!, version: version! }));
    capacity.value = undefined;
    target.value = {};
    selected.value = op;
  }
  function cancel() {
    if (!saving.value) selected.value = undefined;
  }
  function changeWarehouse(value?: string, option?: Option) {
    target.value = { targetWarehouseId: value, targetWarehouseName: option?.label };
  }
  function changeBin(value?: string, option?: Option) {
    target.value.targetBinId = value;
    target.value.targetBinName = option?.label;
  }
  const ready = computed(() => {
    const op = selected.value;
    if (!op || !available.value.includes(op) || !eligible(op)) return false;
    if (targets.value.length !== props.rows.length || targets.value.some((row, i) => row.id !== props.rows[i].id || row.version !== props.rows[i].version)) return false;
    if (op === 'pack') return !!capacity.value && Number.isInteger(capacity.value) && capacity.value > 0;
    if (op === 'relocate') return !!target.value.targetWarehouseId && !props.rows.some((row) => row.warehouseId === target.value.targetWarehouseId);
    return true;
  });
  watch(available, (ops) => {
    if (selected.value && (!ops.includes(selected.value) || !isCurrentSession(session))) cancel();
  });
  async function submit() {
    const op = selected.value;
    if (!op || saving.value || !ready.value || !isCurrentSession(session)) return;
    saving.value = true;
    try {
      const input: DispatchInput = { documents: targets.value };
      if (op === 'pack') input.capacity = capacity.value;
      if (op === 'relocate') {
        input.targetWarehouseId = target.value.targetWarehouseId;
        if (target.value.targetBinId && canWrite('transfer', 'targetBinId', true)) input.targetBinId = target.value.targetBinId;
      }
      const { data } = await dispatchStock(op, input);
      if (!isCurrentSession(session)) return;
      const result = props.kind === 'sale' ? '张单据已处理' : op === 'relocate' ? '张调拨草稿已生成' : '张出库草稿已生成，可在成品装箱页生成箱贴';
      message.success(`${data.length} ${result}`);
    } finally {
      // 即使连接中断也必须先刷新原单，不能拿旧版本重放整批。
      saving.value = false;
      selected.value = undefined;
      if (isCurrentSession(session)) emit('saved');
    }
  }
</script>
<style scoped>
  .actions {
    display: flex;
    justify-content: flex-start;
  }
  :deep(.ant-select) {
    width: 100%;
  }
</style>
