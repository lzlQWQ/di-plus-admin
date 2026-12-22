import { computed, shallowRef, watch } from 'vue';
import { theme } from 'ant-design-vue';
import type { Id } from '/@/types/id';
import './catalog.less';

interface ProductRow {
  id?: Id;
}

// 后端记录按主键跟踪。尚未保存的款色、款码没有主键，按对象跟踪，避免删除或重排后指向下一行。
export function useProductRow(records: () => readonly ProductRow[]) {
  const current = shallowRef<Id | ProductRow>();
  const { token } = theme.useToken();
  const colors = computed(() => ({
    '--product-surface': token.value.colorBgContainer,
    '--product-ink': token.value.colorTextBase,
    '--product-accent': token.value.colorPrimary,
  }));

  watch(records, (rows) => {
    if (current.value != null && !rows.some((row) => (row.id ?? row) === current.value)) current.value = undefined;
  });

  return (row: ProductRow, index = 0) => {
    const key = row.id ?? row;
    const select = () => {
      current.value = key;
    };
    return {
      class: ['product-row', { 'product-row-even': index % 2 === 1 }],
      style: colors.value,
      'aria-current': current.value === key ? true : undefined,
      onClick: select,
      onFocusin: select,
    };
  };
}
