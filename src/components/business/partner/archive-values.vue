<template>
  <div v-if="visible && (failed || loading || columns.length)" class="archive-values" :aria-busy="loading">
    <span v-if="failed" role="status">
      {{ label }}字段加载失败
      <a-button type="link" size="small" @click.stop="reload">重试</a-button>
    </span>
    <a-spin v-else-if="loading" size="small" :delay="150" />
    <template v-else>
      <span v-for="column in columns" :key="column.key" class="archive-field">
        <span class="archive-label">{{ column.title }}</span>
        <span>{{ formatReferences(items.map((item) => column.headerValue(item))) || '—' }}</span>
      </span>
    </template>
  </div>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import type { Module } from '/@/components/business/design/modules';
  import type { Id } from '/@/types/id';
  import { formatReferences } from './archive-fields';

  const props = defineProps<{ source: Module; label: string; ids?: readonly Id[] | null; enabled: boolean }>();
  const items = computed(() => props.ids ?? []);
  const visible = computed(() => props.enabled && !!items.value.length);
  const { columns, loading, failed, reload } = useReferenceFields<Id>({
    source: () => props.source, get label() { return props.label; },
    slot: 'archive', view: 'detail',
    rows: () => items.value, id: (id) => id, enabled: () => visible.value,
  });
</script>
<style scoped>
  .archive-values {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 12px;
    margin-block: 4px;
    font-size: 12px;
    line-height: 1.6;
    overflow-wrap: anywhere;
  }
  .archive-field { min-width: 0; }
  .archive-label { color: var(--di-secondary); margin-inline-end: 6px; }
</style>
