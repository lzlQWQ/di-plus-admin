<template>
  <a-modal open title="试算工作日" :width="520" @cancel="emit('close')">
    <a-form layout="vertical" :disabled="loading" @finish="calculate">
      <a-form-item label="起算日期（含当天）" required>
        <a-date-picker v-model:value="start" value-format="YYYY-MM-DD" :allow-clear="false" />
      </a-form-item>
      <a-form-item label="需要工作天数" required>
        <a-input-number v-model:value="days" :min="1" :max="365" :precision="0" />
      </a-form-item>
    </a-form>
    <p>跳过休息日和节假日，计入调班上班日。尚未生成的日期按自然日计入。</p>
    <a-alert v-if="answer" type="success" show-icon :message="'首个工作日 ' + answer.startDate + '，完成日期 ' + answer.endDate" />
    <template #footer>
      <a-button @click="emit('close')">关闭</a-button>
      <a-button type="primary" :loading="loading" @click="calculate">试算</a-button>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { ref, watch, onBeforeUnmount } from 'vue';
  import { message } from 'ant-design-vue';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import { workdayApi } from '/@/api/business/workday/workday-api';
  import type { Estimate } from '/@/api/business/workday/workday-model';
  import { access } from '../calendar';
  const props = defineProps<{ startDate: string }>();
  const emit = defineEmits<{ close: [] }>();
  const { estimate } = access(useUserStore());
  const start = ref(props.startDate),
    days = ref(5),
    loading = ref(false);
  const answer = ref<Estimate>();
  const session = captureSession();
  let closed = false;
  onBeforeUnmount(() => {
    closed = true;
  });
  watch([start, days], () => {
    answer.value = undefined;
  });
  async function calculate() {
    if (!estimate() || !isCurrentSession(session) || loading.value) return;
    if (!start.value || !Number.isInteger(days.value) || days.value < 1 || days.value > 365)
      return message.warning('请选择起算日期并填写 1 至 365 天的整数');
    loading.value = true;
    answer.value = undefined;
    try {
      const { data } = await workdayApi.estimate(start.value, days.value);
      if (!closed && estimate() && isCurrentSession(session)) answer.value = data;
    } finally {
      loading.value = false;
    }
  }
</script>
