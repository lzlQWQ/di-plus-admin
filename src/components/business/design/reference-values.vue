<template>
  <div v-if="enabled && (loading || failed || columns.length)" class="source-values" :class="{ inline }" :aria-busy="loading">
    <span v-if="failed" class="load-error" role="status">
      {{ label }}字段加载失败
      <a-button type="link" size="small" @click.stop="reload">重试</a-button>
    </span>
    <span v-else-if="loading && !columns.length" role="status" class="loading">
      <a-spin size="small" :delay="150" /> 正在读取{{ label }}字段
    </span>
    <template v-else>
      <span v-for="column in columns" :key="column.key" class="source-field">
        <span class="source-label">{{ column.title }}</span>
        <span class="source-text">{{ column.companyDisplay(item) }}</span>
      </span>
    </template>
  </div>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import { useReferenceFields } from './reference-fields';

  const props = withDefaults(defineProps<{
    source?: string;
    label: string;
    id?: string | null;
    enabled: boolean;
    view?: 'detail' | 'list';
    inline?: boolean;
  }>(), { view: 'detail' });

  const item = computed(() => ({ id: props.id }));
  const { columns, loading, failed, reload } = useReferenceFields({
    source: () => props.source,
    get label() { return props.label; },
    get view() { return props.view; },
    slot: 'selected',
    enabled: () => props.enabled,
    rows: () => [item.value],
    id: row => row.id,
  });
</script>
<style scoped>
  .source-values {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 16px;
    width: 100%;
    min-width: 0;
    margin-block: 4px;
    font-size: 12px;
    line-height: 1.6;
    overflow-wrap: anywhere;
  }

  .source-values.inline {
    display: inline-flex;
    width: auto;
    max-width: 100%;
    margin-block: 0;
  }

  .source-field {
    min-width: 0;
  }

  .source-label,
  .loading {
    color: var(--ant-color-text-secondary, #68677b);
    margin-inline-end: 6px;
  }

  .source-text {
    white-space: pre-wrap;
  }

  .load-error {
    color: var(--ant-color-error, #bd3b37);
  }
</style>
