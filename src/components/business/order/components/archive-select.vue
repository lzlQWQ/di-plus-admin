<template>
  <a-select
    v-bind="$attrs"
    :options="options"
    :disabled="disabled"
    :dropdown-match-select-width="columns.length ? 440 : true"
    @dropdown-visible-change="toggle"
  >
    <template #option="{ value, label }">
      <div class="archive-option">
        <span>{{ label }}</span>
        <span v-for="column in columns" :key="column.key">{{ column.title }} · {{ column.companyDisplay({ value }) }}</span>
      </div>
    </template>
  </a-select>
</template>
<script setup lang="ts">
  import { ref } from 'vue';
  import type { Id } from '/@/types/id';
  import type { SelectOption } from '/@/types/select-option';
  import { type OrderSource, useOrderColumns } from '../reference-columns';

  defineOptions({ inheritAttrs: false });
  const props = defineProps<{
    options: SelectOption[];
    source: OrderSource;
    sourceLabel: string;
    enabled: boolean;
    disabled?: boolean;
    resolveId?: (value: Id) => Id | undefined;
  }>();
  const emit = defineEmits<{ dropdownVisibleChange: [open: boolean] }>();
  const expanded = ref(false);
  function toggle(open: boolean) {
    expanded.value = open;
    emit('dropdownVisibleChange', open);
  }
  const columns = useOrderColumns<Pick<SelectOption, 'value'>>({
    source: () => props.source, label: props.sourceLabel, slot: 'candidate', view: 'list',
    rows: () => props.options,
    id: row => typeof row.value !== 'string' ? undefined : props.resolveId ? props.resolveId(row.value) : row.value,
    enabled: () => expanded.value && props.enabled && !props.disabled,
  });
</script>
<style scoped>
  .archive-option {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 14px;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .archive-option span + span {
    color: var(--di-secondary);
    font-size: 12px;
  }
</style>
