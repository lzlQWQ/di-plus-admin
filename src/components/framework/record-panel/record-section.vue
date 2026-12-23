<template>
  <section class="record-section" :class="{ 'record-section-child': child }" :aria-label="title">
    <div class="record-section-heading">
      <strong>{{ title }}</strong>
      <slot name="meta" />
      <span v-if="hint">{{ hint }}</span>
    </div>
    <slot />
  </section>
</template>
<script setup lang="ts">
  defineProps<{ title: string; hint?: string; child?: boolean }>();
</script>
<style scoped lang="less">
  .record-section {
    min-width: 0;
    container-type: inline-size;
  }
  .record-section-child {
    margin-top: 16px;
    border-top: 1px solid var(--di-border);
    padding-top: 16px;
  }
  .record-section-heading {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
    margin-bottom: 12px;
    color: var(--di-secondary);
    font-size: 13px;
    strong {
      font-size: 15px;
      color: var(--di-text);
    }
  }
</style>
