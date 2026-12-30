<template>
  <span v-if="detail" class="source-reference-label" :title="detail">{{ detail }}</span>
</template>

<script setup lang="ts">
  defineProps<{ detail?: string }>();
</script>

<style scoped lang="less">
  .source-reference-label {
    display: inline-block;
    max-width: min(36ch, 45vw);
    margin-inline-start: 8px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    vertical-align: bottom;
    color: var(--di-secondary);
    font-size: 12px;
  }
</style>
