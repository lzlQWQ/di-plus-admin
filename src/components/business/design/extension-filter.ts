import { h, type Ref } from 'vue';
import { registerHeaderFilter } from '/@/components/framework/record-list/header-filters';
import { filterValues, type Values, type Visible } from './page-design';
import ExtensionHeader from './extension-header.vue';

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
