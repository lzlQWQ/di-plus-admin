import { computed, shallowRef, type Ref } from 'vue';
import { useUserStore } from '/@/store/modules/system/user';
import { extensionLabel } from '/@/components/business/design/page-design';
import { provideRowSheet, useRowColumns, type DetailRow } from '/@/components/business/design/row-columns';

/** 各页签单独保存。以服务器行主键匹配基线，允许同名、排序以及混合增改。 */
export function usePartnerRows(
  group: 'lines' | 'payTypes' | 'attachments',
  props: { archiveId?: string | null },
  rows: Ref<DetailRow[]>,
  writable: () => boolean
) {
  const user = useUserStore();
  const dynamic = useRowColumns();
  const saved = shallowRef(new Map<string, DetailRow>());
  const current = computed(() => ({ id: props.archiveId, [group]: rows.value }));
  const original = computed(() => ({ id: props.archiveId, [group]: [...saved.value.values()] }));
  const permission = group === 'lines' ? 'partner:factory:update' : 'partner:supplier:update';
  provideRowSheet(() => current.value, () => writable() && user.hasPermission(permission), () => original.value);

  function reset(items: DetailRow[]) {
    saved.value = new Map(items.filter((row) => row.id).map((row) => [row.id!, { id: row.id, rowExtensions: row.rowExtensions }]));
  }

  function patch(row: DetailRow, output: object = {}) {
    return dynamic.patch(group, row, row.id ? saved.value.get(row.id) : undefined, output);
  }

  const columns = computed(() => dynamic.columns(group));
  function label(row: DetailRow, key: string) {
    const field = columns.value.find((column) => column.dataIndex === key);
    return field ? extensionLabel(field.dynamic, row.rowExtensions) : undefined;
  }

  return {
    columns,
    label,
    patch,
    reset,
    issue: () => dynamic.missing(current.value, original.value, (section) => section === group)?.message,
  };
}
