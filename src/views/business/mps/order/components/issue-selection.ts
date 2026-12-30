import Decimal from 'decimal.js';
import { computed, ref, shallowRef } from 'vue';

const Units = Decimal.clone({ precision: 48 });

interface Option {
  occupied: boolean;
  quantity?: string;
}

// 表头筛选后，全选和提交都只认当前结果中的可下达行。清除筛选不恢复先前隐藏的勾选。
export function useIssueSelection<T extends Option>(key: (row: T) => string, blocked: () => boolean) {
  const visible = shallowRef<readonly T[]>([]);
  const selected = ref<string[]>([]);
  const unavailable = (row: T) => row.occupied !== false || !key(row) || !row.quantity;
  const eligible = computed(() => new Map(visible.value.filter((row) => !unavailable(row)).map((row) => [key(row), row])));
  const chosen = computed(() => selected.value.flatMap((id) => eligible.value.get(id) ?? []));
  const quantity = computed(() => chosen.value.reduce((sum, row) => sum.plus(row.quantity!), new Units(0)).toFixed());
  function keepVisible(rows: readonly T[]) {
    visible.value = rows;
    selected.value = selected.value.filter((id) => eligible.value.has(id));
  }
  function select(keys: string[]) {
    if (blocked()) return;
    selected.value = [...new Set(keys.filter((id) => eligible.value.has(id)))];
  }
  const rowSelection = computed(() => ({
    selectedRowKeys: selected.value,
    onChange: select,
    getCheckboxProps: (row: T) => ({ disabled: blocked() || unavailable(row) }),
  }));
  const all = computed(() => !!eligible.value.size && selected.value.length === eligible.value.size);
  const toggleAll = () => select(all.value ? [] : [...eligible.value.keys()]);
  return { rowSelection, keepVisible, chosen, quantity, eligible, visible, toggleAll, all };
}
