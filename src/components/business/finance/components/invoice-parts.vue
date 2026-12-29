<template>
  <div class="invoice-parts" data-change-field="invoiceParts">
    <div v-for="(row, index) in rows" :key="index" class="invoice-row">
      <a-form-item :label="rows.length === 1 ? '发票号码' : '第 ' + (index + 1) + ' 张票号'">
        <a-input
          :value="row.invoiceNo"
          :maxlength="64"
          :disabled="disabled"
          placeholder="请输入票号，保留前导零"
          @update:value="update(index, { invoiceNo: $event })"
        />
      </a-form-item>
      <a-form-item v-if="payable || rows.length > 1" label="发票金额">
        <DecimalNumber
          :value="row.invoiceAmount"
          :disabled="disabled"
          :controls="false"
          style="width: 100%"
          @update:value="update(index, { invoiceAmount: $event })"
        />
      </a-form-item>
      <a-button v-if="rows.length > 1" :disabled="disabled" type="link" danger @click="remove(index)">移除</a-button>
    </div>
    <a-space wrap>
      <a-button v-if="allowSplit" :disabled="disabled || rows.length >= 20" @click="add">添加发票</a-button>
      <span v-if="rows.length > 1">已分 {{ displayDecimal(summary.sum) }}，剩余 {{ displayDecimal(summary.remaining) }}</span>
      <span v-if="total">应登记 {{ displayDecimal(total.replace(/^-/, '')) }}</span>
    </a-space>
    <p v-if="rows.length > 1">请按原币填写每张发票的金额，合计须与应登记金额一致。审核时整单确认。</p>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { displayDecimal } from '/@/lib/decimal';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import { invoiceBreakdown } from '/@/api/business/finance/finance-model';
  import type { InvoicePart } from '/@/api/business/finance/finance-api';

  const props = defineProps<{ rows: InvoicePart[]; total?: string; disabled: boolean; allowSplit: boolean; payable?: boolean }>();
  const emit = defineEmits<{ 'update:rows': [rows: InvoicePart[]] }>();
  const summary = computed(() => invoiceBreakdown(props.rows, props.total));
  function update(index: number, patch: Partial<InvoicePart>) {
    emit('update:rows', props.rows.map((row, i) => (index === i ? { ...row, ...patch } : row)));
  }
  function add() {
    if (props.disabled || !props.allowSplit || props.rows.length >= 20) return;
    const remaining = summary.value.remaining;
    const invoiceAmount = remaining.startsWith('-') || remaining === '0.00' ? null : remaining;
    emit('update:rows', [...props.rows, { invoiceNo: '', invoiceAmount }]);
  }
  function remove(index: number) {
    if (props.disabled || props.rows.length <= 1) return;
    const rows = props.rows.filter((_, i) => i !== index);
    if (rows.length === 1 && props.payable) rows[0] = { ...rows[0], invoiceAmount: props.total?.replace(/^-/, '') ?? null };
    emit('update:rows', rows);
  }
</script>

<style scoped>
  .invoice-row {
    display: flex;
    align-items: flex-end;
    gap: 8px;
    flex-wrap: wrap;
    margin-bottom: 12px;
  }
  .invoice-row :deep(.ant-form-item) {
    flex: 1 1 150px;
    margin-bottom: 0;
  }
  .invoice-parts {
    margin-bottom: 12px;
  }
</style>
