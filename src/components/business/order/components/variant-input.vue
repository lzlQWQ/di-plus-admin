<template>
  <a-auto-complete
    :value="lines[0]?.[field]"
    :disabled="disabled"
    :options="choices"
    :filter-option="filter"
    :dropdown-match-select-width="260"
    :placeholder="title"
    allow-clear
    @focus="$emit('focus')"
    @update:value="change"
  >
    <a-input :aria-label="title" :maxlength="limit" />
  </a-auto-complete>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import type { Line } from '/@/api/business/order/order-api';
  import { changeVariant, variantChoices, type ArchiveVariant, type VariantField } from '/@/components/business/order/components/po-grid';
  const props = defineProps<{
    lines: Line[];
    field: VariantField;
    catalog?: ArchiveVariant;
    disabled: boolean;
    lineWrite: (key: string, line: Line) => boolean;
  }>();
  defineEmits<{ focus: [] }>();
  const title = computed(() => ({ color: '颜色', colorCode: '色号', spec: '规格', sizeName: '尺码' })[props.field]);
  const limit = computed(() => (['sizeName', 'colorCode'].includes(props.field) ? 100 : 180));
  const choices = computed(() => variantChoices(props.catalog, props.field).filter((o) => o.raw.length <= limit.value));
  function filter(input: string, option?: { label?: string }) {
    return !!option?.label?.toLowerCase().includes(input.trim().toLowerCase());
  }
  function change(value?: string) {
    if (props.disabled || !props.lines.every((l) => props.lineWrite(props.field, l))) return;
    const chosen = choices.value.find((o) => o.value === value);
    const raw = chosen?.raw ?? value;
    if (raw && raw.length > limit.value) return;
    for (const line of props.lines) changeVariant(line, props.field, raw, props.catalog, props.lineWrite, chosen?.row);
  }
</script>
