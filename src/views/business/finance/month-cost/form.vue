<template>
  <a-modal v-model:open="open" :title="draft?.inbound ? '核定入库成本' : '调整月成本单价'" :mask-closable="false" :closable="!saving" :keyboard="!saving" :width="560" @cancel="cancel">
    <a-form v-if="draft" layout="vertical" :model="draft">
      <p>{{ draft.caption }}</p>
      <p v-if="draft.inbound">本批次本月入库数量 {{ displayDecimal(draft.row.inbound) }}</p>
      <p v-else-if="draft.row.weightedPrice != null">
        月加权单价 {{ displayDecimal(draft.row.weightedPrice) }}
        <a-button type="link" :disabled="saving || compareNumber(price, draft.row.weightedPrice) === 0"
          @click="price = draft.row.weightedPrice">填入单价</a-button>
      </p>
      <a-form-item :label="draft.inbound ? '入库成本金额' : '月成本单价'" required>
        <a-input-number v-model:value="price" :string-mode="true" :min="0" :precision="draft.inbound ? 2 : 4" :disabled="saving"
          :formatter="decimalInput" :placeholder="draft.inbound ? '填写本批次当月全部入库的成本合计' : '请填写本月每单位成本'" style="width: 100%" />
      </a-form-item>
      <a-alert v-if="draft.inbound" type="info" message="请按本账簿统一币种核对本批次入库总额。同仓同货品、同单位的入库金额补齐后，系统按期初和本月入库计算加权单价，供核对出库成本。原单及期末单价保持不变。" />
      <a-alert v-else type="info" message="只更新当前月份。已结月份、库存数量和原单单价保持不变。" />
    </a-form>
    <template #footer>
      <a-space>
        <a-button :disabled="saving" @click="cancel">取消</a-button>
        <a-button type="primary" :loading="saving" :disabled="!dirty" @click="submit">{{ draft?.inbound ? '保存入库成本' : '保存调价' }}</a-button>
      </a-space>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { monthCostApi } from '/@/api/business/finance/month-cost/month-cost-api';
  import type { Change, CostRow } from '/@/api/business/finance/month-cost/month-cost-model';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { compareNumber, decimalInput, displayDecimal } from '/@/lib/decimal';
  import { errorReporter } from '/@/lib/error-reporter';

  const props = defineProps<{ writable: boolean; canRecordCost: boolean }>();
  const emit = defineEmits<{ reloadList: [] }>();
  const open = ref(false);
  const saving = ref(false);
  const price = ref<string | null>();
  const draft = ref<{ change: Change; row: CostRow; caption: string; inbound: boolean }>();
  const allowed = computed(() => draft.value?.inbound ? props.canRecordCost : props.writable);
  const original = computed(() => draft.value?.inbound ? draft.value.row.inboundAmount : draft.value?.row.price);
  const dirty = computed(() => !!draft.value && price.value != null && compareNumber(price.value, original.value) !== 0);
  let session = captureSession();
  function showModal(change: Change, row: CostRow, warehouse: string, inbound: boolean) {
    if (!(inbound ? props.canRecordCost : props.writable) || saving.value) return;
    session = captureSession();
    draft.value = { change, row, inbound, caption: [warehouse, change.month, row.itemCode, row.batch].filter(Boolean).join(' · ') };
    price.value = original.value;
    open.value = true;
  }
  function cancel() {
    open.value = false;
    draft.value = undefined;
    price.value = undefined;
  }
  watch(allowed, (active) => { if (!active) cancel(); });
  async function submit() {
    if (!allowed.value || !isCurrentSession(session) || !draft.value || saving.value || !dirty.value) return;
    saving.value = true;
    try {
      const { change, row, inbound } = draft.value;
      const pattern = inbound ? /^\d{1,20}(\.\d{1,2})?$/ : /^\d{1,12}(\.\d{1,4})?$/;
      if (!price.value || !pattern.test(price.value)) return message.warning(inbound ? '金额最多二十位整数、两位小数' : '单价最多十二位整数、四位小数');
      const entry = inbound ? { lotId: row.id, inboundAmount: price.value } : { lotId: row.id, price: price.value };
      await monthCostApi.adjust({ ...change, prices: [entry] });
      if (!isCurrentSession(session)) return;
      message.success(inbound ? '入库成本已保存' : '调价已保存');
      cancel();
      emit('reloadList');
    } catch (error) {
      if (!isCurrentSession(session)) return;
      errorReporter.captureError(error);
      cancel();
      emit('reloadList');
    } finally {
      saving.value = false;
    }
  }
  defineExpose({ showModal });
</script>

<style scoped>
  :deep(.ant-modal-footer) { text-align: left; }
</style>
