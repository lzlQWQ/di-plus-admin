import { computed } from 'vue';
import { useReferenceFields } from '/@/components/business/design/reference-fields';
import type { Id } from '/@/types/id';

export interface ReferenceOption {
  value: unknown;
  children?: readonly ReferenceOption[];
}

// 只取控件已允许展示的分支。顶级分类 0、分组节点与非字符串值都不是业务主键。
export function visibleOptions(nodes: readonly ReferenceOption[]) {
  const keys = new Set<Id>();
  const append = (rows: readonly ReferenceOption[]) => {
    for (const row of rows) {
      if (typeof row.value === 'string' && row.value && row.value.trim() === row.value && row.value !== '0') keys.add(row.value);
      if (row.children?.length) append(row.children);
    }
  };
  append(nodes);
  return [...keys].map((value) => ({ value }));
}

export function useReferenceOptions(options: {
  source: string | (() => string | undefined);
  label: string;
  rows: () => readonly ReferenceOption[];
  enabled: () => boolean;
}) {
  const rows = computed(() => options.enabled() ? visibleOptions(options.rows()) : []);
  const { columns, loading, failed } = useReferenceFields<{ value: Id }>({
    source: options.source, label: options.label, slot: 'option',
    rows: () => rows.value, id: (row) => row.value,
    enabled: () => options.enabled() && !!rows.value.length,
  });
  // 仅用于候选显示，不替换 label、搜索属性、选中值或已存名称。
  const descriptions = computed(() => {
    const result = new Map<Id, string>();
    if (!options.enabled() || loading.value || failed.value || !columns.value.length) return result;
    for (const row of rows.value) {
      const text = columns.value.flatMap((column) => {
        const value = column.headerValue(row);
        return value ? [column.title + ' ' + value] : [];
      }).join(' · ');
      if (text) result.set(row.value, text);
    }
    return result;
  });
  return (value: unknown) => typeof value === 'string' ? descriptions.value.get(value) : undefined;
}
