<template>
  <RecordPanel :open="list.previewOpen" :title="title" :navigation="list.navigation" :dirty="false" @close="list.closePreview()">
    <a-descriptions
      v-if="list.current && fields.length"
      :class="{ 'single-preview': !$slots.children }"
      :column="$slots.children ? { xs: 1, sm: 2 } : 1"
      bordered
      size="small"
    >
      <a-descriptions-item v-for="field in fields" :key="field.key" :label="field.column.title">
        <span v-if="field.column.reference" class="record-text">{{ format(field.value) }}</span>
        <slot v-else name="value" :record="list.current" :column="field.column" :value="field.value">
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
      const column = entry as { title?: string; dataIndex?: string; hidden?: boolean; visible?: boolean;
        reference?: boolean; companyDisplay?: (row: object) => string };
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
      const value = column.reference ? column.companyDisplay?.(record) : record[key];
      return [{ column, key, value }];
    });
  });
  function format(value: unknown) {
    if (typeof value === 'boolean') return value ? '是' : '否';
    return typeof value === 'number' || typeof value === 'string' ? String(value) || '—' : '—';
  }
</script>
<style scoped>
  .single-preview {
    container-type: inline-size;
  }
  .single-preview :deep(.ant-descriptions-view > table) {
    table-layout: fixed;
  }
  .single-preview :deep(.ant-descriptions-item-label) {
    width: 204px;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  @container (max-width: 600px) {
    .single-preview :deep(.ant-descriptions-item-label) {
      width: 34%;
    }
  }
  .single-preview :deep(.ant-descriptions-item-content) {
    overflow-wrap: anywhere;
  }
  .record-text {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
</style>
