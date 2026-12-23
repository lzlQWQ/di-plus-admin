<template>
  <RecordPanel :open="list.previewOpen" :title="title" :navigation="list.navigation" :dirty="false" @close="list.closePreview()">
    <a-descriptions v-if="list.current && fields.length" :column="$slots.children ? { xs: 1, sm: 2 } : 1" bordered size="small">
      <a-descriptions-item v-for="field in fields" :key="field.key" :label="field.column.title">
        <slot name="value" :record="list.current" :column="field.column" :value="field.value">
          <span class="record-text">{{ format(field.value) }}</span>
        </slot>
      </a-descriptions-item>
    </a-descriptions>
    <a-empty v-else description="暂无可查看字段" />
    <slot v-if="list.previewOpen && list.current" name="children" />
  </RecordPanel>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import type { RecordNavigation } from './index';
  import RecordPanel from '../record-panel/index.vue';
  const props = defineProps<{
    title?: string;
    list: { current?: object; previewOpen: boolean; closePreview: () => void; navigation: RecordNavigation };
    columns: readonly object[];
  }>();
  const fields = computed(() => {
    const record = props.list.current as Record<string, unknown> | undefined;
    return props.columns.flatMap((entry) => {
      const column = entry as { title?: string; dataIndex?: string; hidden?: boolean; visible?: boolean };
      const key = column.dataIndex;
      if (
        !record ||
        typeof key !== 'string' ||
        !column.title ||
        column.hidden ||
        column.visible === false ||
        ['operation', 'action', 'operate'].includes(key)
      )
        return [];
      return [{ column, key, value: record[key] }];
    });
  });
  function format(value: unknown) {
    if (typeof value === 'boolean') return value ? '是' : '否';
    return typeof value === 'number' || typeof value === 'string' ? String(value) || '—' : '—';
  }
</script>
<style scoped>
  .record-text {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
</style>
