import { h, type Ref } from 'vue';
import { registerHeaderFilter } from '/@/components/framework/record-list/header-filters';
import { activePreset, filterValues, type Values, type Visible } from './page-design';
import ExtensionHeader from './extension-header.vue';

// 同一字段的可选人员也可能变化。同步父列表实际使用的查询，只移除已经失效的条件。
export function reconcileAppliedFilters(fields: Visible[], current: Values, apply: (value?: string) => void) {
  const kept = activePreset({ pins: [], values: current }, fields).values;
  const count = Object.keys(kept).length;
  if (count !== Object.keys(current).length) apply(count ? JSON.stringify(kept) : undefined);
}

// 快速筛选、固定条件、表头共用同一份授权条件。表头重置只清当前列。
export function useExtensionFilter(
  resource: string,
  searchable: Ref<Visible[]>,
  current: () => Values,
  apply: (next: Values, search: () => void) => void
) {
  registerHeaderFilter(resource, (code, disabled, search) => {
    const item = searchable.value.find(({ field }) => field.code === code && field.active && field.searchable);
    if (!item) return null;
    return h(ExtensionHeader, {
      key: code,
      item,
      value: current()[code],
      disabled,
      onApply(values: string[]) {
        if (disabled || !searchable.value.includes(item) || !item.field.active || !item.field.searchable) return;
        apply(filterValues(searchable.value, { ...current(), [code]: values }), search);
      },
    });
  });
}
