<template>
  <a-auto-complete
    :value="lines[0]?.[field]"
    :disabled="disabled"
    :options="choices"
    :filter-option="filter"
    :dropdown-match-select-width="260"
    @focus="$emit('focus')"
    @update:value="change"
    @blur="checkColor"
  >
    <a-input allow-clear :placeholder="title" :aria-label="title" :maxlength="limit" />
  </a-auto-complete>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { message } from 'ant-design-vue';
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
  function checkColor() {
    if (props.field !== 'colorCode') return;
    const line = props.lines[0];
    const matches = choices.value.filter((o) => o.raw === line?.colorCode);
    if (matches[0]?.disabled || (matches.length > 1 && !matches.some((o) => o.row.name && o.row.name === line.color))) {
      message.warning('该色号对应多种颜色，请核对后选择具体颜色');
    }
  }
  function change(value?: string) {
    if (props.disabled || !props.lines.every((l) => props.lineWrite(props.field, l))) return;
    const matches = choices.value.filter((o) => o.value === value);
    const chosen = matches.length === 1 && !matches[0].disabled ? matches[0] : undefined;
    const raw = chosen?.raw ?? value;
    if (raw && raw.length > limit.value) return;
    for (const line of props.lines) changeVariant(line, props.field, raw, props.catalog, props.lineWrite, chosen?.row);
  }
</script>
