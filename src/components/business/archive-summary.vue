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
    container: archive-summary / inline-size;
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
  /* Descriptions 的断点只看视口，停靠或分栏时按摘要自身宽度改为一行一项。 */
  @container archive-summary (max-width: 560px) {
    .archive-summary :deep(.ant-descriptions-view > table),
    .archive-summary :deep(tbody) {
      display: block;
    }
    .archive-summary :deep(.ant-descriptions-row) {
      display: grid;
      grid-template-columns: min(108px, 40%) minmax(0, 1fr);
    }
    .archive-summary :deep(.ant-descriptions-row > th) {
      width: auto;
    }
    .archive-summary :deep(.ant-descriptions-row > td) {
      border-inline-end: 0;
    }
    .archive-summary :deep(.ant-descriptions-row > :nth-child(n + 3)) {
      border-block-start: 1px solid var(--record-border, var(--di-line));
    }
  }
</style>
