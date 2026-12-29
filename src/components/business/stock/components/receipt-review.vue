<template>
  <a-button
    v-for="action in available"
    :key="action"
    :disabled="disabled || !!saving || !receiptRecords(rows, action).length"
    :loading="saving === action"
    :title="action === 'financeApprove' ? '选择 1 到 100 张已过账且未财审的入库单' : '选择 1 到 100 张已财审的入库单'"
    @click="confirmReview(action)"
  >
    {{ titles[action] }}
  </a-button>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import {
    can, canView, receiptRecords, reviewReceipt, type DocumentRow, type ReceiptAction, type ReceiptKind,
  } from '/@/api/business/stock/stock-api';
  import { can as canCooperate, canView as viewCooperation } from '/@/api/business/cooperation/cooperation-api';

  const props = defineProps<{ kind: ReceiptKind; rows: DocumentRow[]; disabled: boolean }>();
  const emit = defineEmits<{ saved: [] }>();
  const saving = ref<ReceiptAction>();
  const titles = { financeApprove: '批量财审', financeReverse: '撤销财审' };
  const available = computed(() => {
    const kind = props.kind;
    const shared = ['status', 'financeApproved', 'warehouseId', 'quantity'];
    return (Object.keys(titles) as ReceiptAction[]).filter((action) =>
      kind === 'selfin'
        ? can(kind, action) && [...shared, 'progressId'].every((key) => canView(kind, key))
        : canCooperate(kind, action) && [...shared, 'sourceId', 'sourceLineId', 'price', 'totalAmount'].every((key) => viewCooperation(kind, key))
    );
  });

  function confirmReview(action: ReceiptAction) {
    const records = receiptRecords(props.rows, action);
    if (props.disabled || saving.value || !records.length || !available.value.includes(action)) return;
    const session = captureSession();
    const kind = props.kind;
    saving.value = action;
    Modal.confirm({
      title: '确定' + titles[action] + '所选 ' + records.length + ' 张入库单？',
      content: '任一单据版本或状态已变更时，整批不生效。',
      okText: '确定',
      cancelText: '取消',
      onCancel: () => { saving.value = undefined; },
      async onOk() {
        try {
          if (!isCurrentSession(session) || props.disabled || props.kind !== kind || !available.value.includes(action)) return;
          if (JSON.stringify(records) !== JSON.stringify(receiptRecords(props.rows, action))) {
            message.warning('所选单据已变化，请重新核对');
            return;
          }
          await reviewReceipt(kind, action, records);
          if (isCurrentSession(session)) message.success(titles[action] + '完成');
        } catch {
          if (isCurrentSession(session)) message.warning('请刷新核对财审结果后再操作');
        } finally {
          saving.value = undefined;
          if (isCurrentSession(session)) emit('saved');
        }
      },
    });
  }
</script>
