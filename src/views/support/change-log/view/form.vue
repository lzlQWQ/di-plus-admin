<!--  * 系统更新日志 查看  *  * @author lzl  * @date 2026-08-19-->
<template>
  <RecordPanel :navigation="navigation" title="更新日志" :open="visibleFlag" @cancel="onClose" :dirty="false">
    <div>
      <pre>{{ content }}</pre>
      <div v-if="link">
        链接：<a :href="link" target="_blank" rel="noopener noreferrer">{{ link }}</a>
      </div>
    </div>
    <template #footer="{ close: requestClose }">
      <a-space> <a-button type="primary" @click="requestClose">关闭</a-button> </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import type { RecordNavigation } from '/@/components/framework/record-list';
  defineProps<{ navigation?: RecordNavigation }>();
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { ref } from 'vue';
  const visibleFlag = ref(false);
  const content = ref('');
  const link = ref('');
  function show(changeLog: { content: string, link: string }) {
    content.value = changeLog.content;
    link.value = changeLog.link;
    visibleFlag.value = true;
  }
  function onClose() {
    visibleFlag.value = false;
  }
  defineExpose({ show, visibleFlag, close: onClose });
</script>
