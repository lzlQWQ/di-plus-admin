<template>
  <a-auto-complete
    :value="value"
    :options="options"
    :disabled="disabled"
    :filter-option="filter"
    :placeholder="placeholder"
    :dropdown-match-select-width="280"
    allow-clear
    @update:value="change"
  >
    <a-input :maxlength="maxlength" :aria-label="placeholder" :title="value" />
  </a-auto-complete>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import { useDictStore } from '/@/store/modules/system/dict';
  import { activeDict } from '/@/components/business/order/components/po-grid';
  const props = withDefaults(defineProps<{ value?: string; disabled?: boolean; placeholder?: string; maxlength?: number }>(), {
    placeholder: 'PO 号',
    maxlength: 120,
  });
  const emit = defineEmits<{ 'update:value': [string | undefined] }>();
  const dict = useDictStore();
  // 允许手填旧 PO 及保留采购的组合原文，字典仅提供常用候选，不拆分或回写字典。
  const options = computed(() =>
    Array.from(activeDict(dict.getDictData('order_po'), props.maxlength), ([value, name]) => ({
      value,
      label: value === name ? value : value + ' · ' + name,
    }))
  );
  function filter(input: string, option?: { label?: string }) {
    return !!option?.label?.toLowerCase().includes(input.trim().toLowerCase());
  }
  function change(value?: string) {
    if (!props.disabled && (!value || value.length <= props.maxlength)) emit('update:value', value || undefined);
  }
</script>
