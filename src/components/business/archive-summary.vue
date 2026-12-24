<template>
  <a-descriptions v-if="fields.length" class="archive-summary" :column="{ xs: 1, sm: singleColumn ? 1 : 2 }" bordered size="small">
    <a-descriptions-item v-for="field in fields" :key="field.key" :label="field.title">
      <span>{{ field.text }}</span>
    </a-descriptions-item>
  </a-descriptions>
</template>
<script setup lang="ts">
  // 只接收调用方按权限筛选后的只读展示值。
  defineProps<{ singleColumn?: boolean; fields: { key: string; title: string; text: string }[] }>();
</script>
<style scoped>
  .archive-summary {
    min-width: 0;
  }
  .archive-summary :deep(table) {
    table-layout: fixed;
  }
  .archive-summary :deep(.ant-descriptions-item-label) {
    width: clamp(108px, 16%, 144px);
    overflow-wrap: anywhere;
  }
  .archive-summary span {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
</style>
