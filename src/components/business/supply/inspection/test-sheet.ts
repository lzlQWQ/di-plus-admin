import { ref, watch, type Ref } from 'vue';
import { inspectionGroups, isInspectionGroup, inspectionLines, type InspectionGroup, type InspectionLine } from '/@/api/business/supply/quality-lines';
import type { InspectionDraft } from '/@/api/business/supply/quality-model';
import type { SupplyRow } from '/@/api/business/supply/supply-api';
import { provideRowSheet, useRowColumns } from '/@/components/business/design/row-columns';
import type { useInlineFields } from '/@/components/business/design/inline';

function readSheet(detail?: SupplyRow, raw?: InspectionDraft) {
  // 历史卷和疵点首次补录时也要随行移动。临时键仅用于当前草稿，提交前剔除。
  function readLegacy(group: 'rolls' | 'flaws') {
    const rows = inspectionLines(raw?.[group]) ?? [];
    rows.forEach((row, index) => {
      if (!row.id) row.draftKey = 'legacy-' + index;
    });
    return rows;
  }
  return {
    id: detail?.id,
    rolls: readLegacy('rolls'),
    flaws: readLegacy('flaws'),
    tests: inspectionLines(raw?.tests) ?? [],
  };
}

/** 检验单的明细沿用 JSON 字符串接口，动态列组件和工作簿使用同一个可编辑行集合。 */
export function useInspectionSheet(
  extra: ReturnType<typeof useInlineFields>,
  open: Ref<boolean>,
  draft: Ref<InspectionDraft>,
  write: (key: string) => boolean,
  blocked: () => boolean
) {
  const columns = useRowColumns(extra.design);
  const sheet = ref(readSheet());
  let original: ReturnType<typeof readSheet> | undefined;
  function resetSheet(detail?: SupplyRow, raw?: InspectionDraft) {
    original = detail ? readSheet(detail, raw) : undefined;
    sheet.value = readSheet(detail, raw);
  }
  const writable = (group: string) => open.value && !blocked() && isInspectionGroup(group) && write(group);
  provideRowSheet(() => sheet.value, writable, () => original);
  for (const group of inspectionGroups) {
    watch(() => sheet.value[group], rows => {
      if (writable(group)) draft.value[group] = JSON.stringify(rows);
    }, { deep: true, flush: 'sync' });
  }
  function changeRows(group: InspectionGroup, rows: InspectionLine[]) {
    if (writable(group)) sheet.value[group] = rows;
  }
  function validateRows(values: Record<string, string | null>) {
    return columns.missing(sheet.value, original, group => Object.hasOwn(values, group) && write(group));
  }
  function prepareRows(values: Record<string, string | null>) {
    for (const group of inspectionGroups) {
      if (!values[group]) continue;
      const rows = inspectionLines(values[group]);
      if (!rows) continue;
      const submitted = [...rows];
      columns.prepare(group, { [group]: rows }, original, submitted);
      values[group] = JSON.stringify(submitted);
    }
  }
  return { sheet, resetSheet, changeRows, validateRows, prepareRows };
}
