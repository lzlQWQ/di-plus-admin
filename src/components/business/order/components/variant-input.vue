<template>
  <a-auto-complete
    :value="lines[0]?.[field]"
    :disabled="disabled"
    :options="choices"
    :filter-option="filter"
    :dropdown-match-select-width="optionFields.length ? 400 : 260"
    @dropdown-visible-change="expanded = $event"
    @focus="$emit('focus')"
    @update:value="change"
    @blur="checkColor"
  >
    <template #option="{ label, row }">
      <div class="variant-option">
        <span>{{ label }}</span>
        <span v-for="column in optionFields" :key="column.key">{{ column.title }} · {{ column.companyDisplay(row) }}</span>
      </div>
    </template>
    <a-input allow-clear :title="lines[0]?.[field]" :placeholder="title" :aria-label="title" :maxlength="limit" />
  </a-auto-complete>
</template>

<script setup lang="ts">
  import { canQueryItem } from '/@/api/business/product/item/item-stage';
  import { computed, ref } from 'vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { useOrderColumns } from '../reference-columns';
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
  const user = useUserStore();
  const expanded = ref(false);
  const isSize = computed(() => props.field === 'sizeName');
  const optionFields = useOrderColumns<ArchiveVariant['sizes'][number]>({
    source: () => isSize.value ? 'productSize' : 'productColor',
    label: props.field === 'sizeName' ? '尺码' : '颜色',
    slot: 'variant', view: 'list',
    rows: () => choices.value.map(choice => choice.row),
    id: row => isSize.value ? row?.sizeId : row?.colorId,
    enabled: () => expanded.value && !props.disabled && props.field !== 'spec' &&
      props.lines.every(line => props.lineWrite(props.field, line)) &&
      canQueryItem(user) && user.canViewField('productItem', isSize.value ? 'sizes' : 'colors') &&
      choices.value.some(choice => isSize.value ? !!choice.row.sizeId : !!choice.row.colorId),
  });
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
<style scoped>
  .variant-option {
    display: flex;
    gap: 2px 12px;
    flex-wrap: wrap;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .variant-option span + span {
    color: var(--di-secondary);
    font-size: 12px;
  }
</style>
