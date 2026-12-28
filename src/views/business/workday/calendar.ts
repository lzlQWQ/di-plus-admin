import dayjs from 'dayjs';
import type { Workday, WorkdayChange, WorkdayKind } from '/@/api/business/workday/workday-model';
import { WORKDAY_KIND_ENUM } from '/@/constants/business/workday/workday-const';
import type { Appearance } from '/@/components/business/design/page-design';
import { missingRequired } from '/@/components/business/design/required-fields';
import { mainViolation } from '/@/components/business/design/value-rule';
export { access } from '/@/components/business/workday/access';

export const validMonth = (month: string) => /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month);
export const typeName = (row: Workday) => (row.kind ? WORKDAY_KIND_ENUM[row.kind]?.desc ?? '—' : row.id ? '—' : '未生成');
export function calendarCells(month: string, rows: readonly Workday[]) {
  if (!validMonth(month)) return [];
  const start = dayjs(month + '-01');
  const offset = (start.day() + 6) % 7;
  const byDate = new Map(rows.map((row) => [row.day, row]));
  return Array.from({ length: Math.ceil((offset + start.daysInMonth()) / 7) * 7 }, (_, index) => {
    const n = index - offset + 1;
    if (n < 1 || n > start.daysInMonth()) return undefined;
    const day = start.date(n).format('YYYY-MM-DD');
    return { day, n, row: byDate.get(day) };
  });
}

export function changes(
  rows: readonly Workday[],
  values: { kind?: WorkdayKind; remark?: string },
  edit: (name: string) => boolean,
  extensions?: WorkdayChange['extensions']
): WorkdayChange[] {
  if (!rows.length || rows.some((row) => !row.id || row.version == null)) return [];
  return rows.flatMap((row) => {
    const patch: WorkdayChange = { id: row.id!, version: row.version! };
    if (edit('kind') && values.kind && row.kind !== values.kind) patch.kind = values.kind;
    if (edit('remark') && values.remark !== undefined && (row.remark ?? '') !== values.remark) patch.remark = values.remark;
    if (rows.length === 1 && extensions && Object.keys(extensions).length) patch.extensions = extensions;
    return Object.keys(patch).length > 2 ? [patch] : [];
  });
}

export function remarkIssue(appearance: Appearance | undefined, days: readonly Workday[], patches: readonly WorkdayChange[]) {
  for (const patch of patches) {
    if (patch.remark === undefined) continue;
    const original = days.find((row) => row.id === patch.id);
    if (!original) return '日期已变化，请刷新后重试';
    const writable = (key: string) => key === 'remark';
    if (missingRequired(appearance, patch, original, writable)) return original.day + ' 的备注为必填，不能清空';
    const issue = mainViolation(appearance, patch, original, writable);
    if (issue) return original.day + ' 的备注，' + issue.message;
  }
}
