<template>
  <a-modal v-model:open="open" title="调整月成本单价" :mask-closable="false" :closable="!saving" :keyboard="!saving" :width="560" @cancel="cancel">
    <a-form v-if="draft" layout="vertical" :model="draft">
      <p>{{ draft.caption }}</p>
      <a-form-item label="月成本单价" required>
        <a-input-number v-model:value="price" :string-mode="true" :min="0" :precision="4" :disabled="saving"
          :formatter="decimalInput" placeholder="请填写本月每单位成本" style="width: 100%" />
      </a-form-item>
      <a-alert type="info" message="只更新当前月份。已结月份、库存数量和原单单价保持不变。" />
    </a-form>
    <template #footer>
      <a-space>
        <a-button :disabled="saving" @click="cancel">取消</a-button>
        <a-button type="primary" :loading="saving" :disabled="!dirty" @click="submit">保存调价</a-button>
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
  import { compareNumber, decimalInput } from '/@/lib/decimal';
  import { errorReporter } from '/@/lib/error-reporter';

  const props = defineProps<{ writable: boolean }>();
  const emit = defineEmits<{ reloadList: [] }>();
  const open = ref(false);
  const saving = ref(false);
  const price = ref<string | null>();
  const draft = ref<{ change: Change; row: CostRow; caption: string }>();
  const dirty = computed(() => !!draft.value && price.value != null && compareNumber(price.value, draft.value.row.price) !== 0);
  let session = captureSession();
  function showModal(change: Change, row: CostRow, warehouse: string) {
    if (!props.writable || saving.value) return;
    session = captureSession();
    draft.value = { change, row, caption: [warehouse, change.month, row.itemCode, row.batch].filter(Boolean).join(' · ') };
    price.value = row.price;
    open.value = true;
  }
  function cancel() {
    open.value = false;
    draft.value = undefined;
    price.value = undefined;
  }
  watch(() => props.writable, (allowed) => { if (!allowed) cancel(); });
  async function submit() {
    if (!props.writable || !isCurrentSession(session) || !draft.value || saving.value || !dirty.value) return;
    saving.value = true;
    try {
      if (!price.value || !/^\d{1,12}(\.\d{1,4})?$/.test(price.value)) return message.warning('单价最多十二位整数、四位小数');
      await monthCostApi.adjust({ ...draft.value.change, prices: [{ lotId: draft.value.row.id, price: price.value }] });
      if (!isCurrentSession(session)) return;
      message.success('调价已保存');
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
