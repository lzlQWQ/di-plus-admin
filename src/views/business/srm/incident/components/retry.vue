<template>
  <a-popconfirm
    v-if="canRetry(kind)"
    :key="JSON.stringify([kind, row?.id, row?.version])"
    :title="kind === 'scan' ? '只补扫所选组合，按公司配置生成任务和提醒？' : '只重新匹配所选任务的接收人，并发送站内提醒？'"
    ok-text="确认执行"
    cancel-text="取消"
    :disabled="disabled || saving || !eligible"
    @confirm="retry"
  >
    <a-button type="primary" :loading="saving" :disabled="disabled || !eligible" :title="eligible ? '' : '请选择一条待处理记录'">
      {{ kind === 'scan' ? '补扫所选组合' : '重新匹配并提醒' }}
    </a-button>
  </a-popconfirm>
</template>
<script setup lang="ts">
  import { computed, onBeforeUnmount, ref } from 'vue';
  import { message } from 'ant-design-vue';
  import { canRetry, type RetryKind } from '/@/api/business/srm/incident/incident-model';
  import { incidentApi } from '/@/api/business/srm/incident/incident-api';
  import type { ReviewTask } from '/@/api/business/srm/review/review-model';
  import type { Versioned } from '/@/api/business/srm/relation/relation-model';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';

  const props = defineProps<{ kind: RetryKind; row?: ReviewTask | Versioned; disabled: boolean }>();
  const emit = defineEmits<{ busy: [value: boolean]; reloadList: [] }>();
  const eligible = computed(() => {
    const { row, kind } = props;
    return !!row && (kind === 'scan' || ('status' in row && row.status === 'PENDING' && row[kind] === true));
  });
  const saving = ref(false);
  let mounted = true;
  onBeforeUnmount(() => { mounted = false; });
  async function retry() {
    const { row, kind } = props;
    if (!row || props.disabled || saving.value || !eligible.value || !canRetry(kind)) return;
    const session = captureSession();
    const current = () => mounted && isCurrentSession(session) && canRetry(kind);
    saving.value = true;
    emit('busy', true);
    try {
      const { data } = await (kind === 'scan' ? incidentApi.retryScan(row) : incidentApi.retry(row));
      if (!current()) return;
      if (kind === 'scan' && data.processed === 1) {
        message[data.failed ? 'warning' : 'success'](`组合补扫完成，已发送 ${data.sent} 条提醒，失败 ${data.failed} 条`);
      } else if (kind !== 'scan' && data.sent === 1) message.success('已重新匹配并发送站内提醒');
      else message.warning('未确认处理成功，请刷新核对异常状态');
    } catch (error) {
      if (!current()) return;
      errorReporter.captureError(error);
      const { code } = readSaveFailure(error);
      if (!code || code === 30004) message.warning('请求结果未知，请刷新核对后再操作');
    } finally {
      saving.value = false;
      emit('busy', false);
      if (current()) emit('reloadList');
    }
  }
</script>
