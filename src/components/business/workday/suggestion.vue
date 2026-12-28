<template>
  <span v-if="allowed && date">
    <span v-if="loading">正在核对工作日历…</span>
    <template v-else-if="failed">
      日历核对失败
      <a-button type="link" size="small" :disabled="disabled" @click="check">重试</a-button>
    </template>
    <template v-else-if="suggestion && suggestion !== date">
      <span>当天休息</span>
      <a-button type="link" size="small" :disabled="disabled" @click="apply">改至 {{ suggestion }}</a-button>
    </template>
    <span v-else-if="suggestion">当日可排产</span>
  </span>
</template>
<script setup lang="ts">
  import { computed, ref, watch, onBeforeUnmount } from 'vue';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import { workdayApi } from '/@/api/business/workday/workday-api';
  import { access } from './access';
  const props = defineProps<{ date?: string; disabled: boolean }>();
  const emit = defineEmits<{ choose: [date: string] }>();
  const { estimate } = access(useUserStore());
  const allowed = computed(estimate);
  const session = captureSession();
  const loading = ref(false),
    failed = ref(false),
    suggestion = ref('');
  let sequence = 0;
  async function check() {
    const request = ++sequence;
    failed.value = false;
    loading.value = false;
    suggestion.value = '';
    if (!allowed.value || !props.date || !isCurrentSession(session)) return;
    loading.value = true;
    try {
      const { data } = await workdayApi.estimate(props.date, 1);
      if (request === sequence && allowed.value && isCurrentSession(session)) suggestion.value = data.startDate;
    } catch {
      if (request === sequence) failed.value = true;
    } finally {
      if (request === sequence) loading.value = false;
    }
  }
  function apply() {
    if (!props.disabled && allowed.value && suggestion.value && isCurrentSession(session)) emit('choose', suggestion.value);
  }
  watch([() => props.date, allowed], check, { immediate: true, flush: 'sync' });
  onBeforeUnmount(() => {
    ++sequence;
  });
</script>
