import { computed } from 'vue';
import { useUserStore } from '/@/store/modules/system/user';
import type { Module } from '/@/components/business/design/modules';
import { useReferenceFields } from '/@/components/business/design/reference-fields';
import { useReferenceOptions } from '/@/components/business/design/reference-options';

export interface Reference<Row> {
  source: Module | (() => Module | undefined);
  label: string;
  slot: string;
  id: (row: Row) => unknown;
  enabled?: () => boolean;
  refreshKey?: () => unknown;
}

/** 主键一律沿用业务接口返回的原字符串。姓名、款码、工时、字典项和行号均不能代替关联主键。 */
export function referenceId(id: unknown) {
  return typeof id === 'string' && /^[1-9]\d{0,18}$/.test(id) && (id.length < 19 || id <= '9223372036854775807') ? id : undefined;
}

export function shownColumn(columns: readonly { dataIndex?: unknown; showFlag?: boolean }[], key: string) {
  return columns.some((column) => column.dataIndex === key && column.showFlag !== false);
}

/** 列仅附加到展示表格，保留本地列设置、原有行动态字段及服务端请求的筛选白名单。 */
export function useSourceColumns<Row extends object>(
  rows: () => readonly Row[],
  enabled: () => boolean,
  sources: Reference<Row>[],
  view: 'list' | 'detail' = 'list'
) {
  const user = useUserStore();
  const groups = sources.map(({ source, label, slot, id, enabled: visible, refreshKey }) => {
    const allowed = () => user.permissionsReady && enabled() && (!visible || visible());
    const fields = useReferenceFields<Row>({
      source, label, slot, view, enabled: allowed, refreshKey,
      rows: () => allowed() ? rows() : [],
      id: (row) => allowed() ? referenceId(id(row)) : undefined,
    });
    return computed(() => !allowed() || fields.loading.value || fields.failed.value ? [] : fields.columns.value);
  });
  return computed(() => groups.flatMap((group) => group.value));
}

/** 单次批读下拉候选。仅供 option 渲染，历史标签和选中值仍由业务控件维护。 */
export function useOptionNotes<Row extends object>(
  rows: () => readonly Row[],
  enabled: () => boolean,
  sources: Reference<Row>[]
) {
  const user = useUserStore();
  const notes = sources.map(({ source, label, id, enabled: visible }) => useReferenceOptions({
    source,
    label,
    enabled: () => user.permissionsReady && enabled() && (!visible || visible()),
    rows: () => rows().map((row) => ({ value: referenceId(id(row)) })),
  }));
  return (value: unknown) => notes.map((note) => note(value)).filter(Boolean).join(' · ') || undefined;
}
