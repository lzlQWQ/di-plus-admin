import type { CuttingFields, CuttingPlan, CuttingRoster } from '/@/api/business/cutting/plan/plan-model';
import type { Id } from '/@/types/id';

// 同一业务员工可承担不同岗位。字段权限、顺序、隐藏状态分别管理。
export const duties = [
  { key: 'loosenEmployeeIds', names: 'loosenEmployeeNames', label: '松布责任人' },
  { key: 'spreadEmployeeIds', names: 'spreadEmployeeNames', label: '拉布责任人' },
  { key: 'cutEmployeeIds', names: 'cutEmployeeNames', label: '裁剪责任人' },
  { key: 'bindEmployeeIds', names: 'bindEmployeeNames', label: '绑菲责任人' },
] as const;
export type Duty = typeof duties[number];
export type CrewKey = Duty['key'];
export const dutyFor = (key: string) => duties.find((entry) => entry.key === key || entry.names === key);

export function validMembers(ids: unknown): ids is Id[] {
  return Array.isArray(ids) && ids.every((id) => typeof id === 'string' && /^[1-9]\d{0,18}$/.test(id) &&
    (id.length < 19 || id <= '9223372036854775807')) && new Set(ids).size === ids.length;
}

// 空数组表示该岗可见、尚未登记。缺主键、缺姓名或不等长都不能按空组回传。
export function complete(row: CuttingPlan, role: Duty) {
  const ids = row[role.key], names = row[role.names];
  return validMembers(ids) && Array.isArray(names) && ids.length === names.length &&
    names.every((name) => typeof name === 'string' && !!name.trim());
}

export function crewText(row: CuttingPlan, field: string) {
  const role = dutyFor(field);
  if (!role || !complete(row, role)) return '—';
  return row[role.names]?.join('、') || '—';
}

export function previousNames(row: CuttingPlan | undefined, role: Duty): Record<Id, string> {
  if (!row || !complete(row, role)) return {};
  const ids = row[role.key]!, labels = row[role.names]!;
  return Object.fromEntries(ids.map((id, index) => [id, labels[index]]));
}

export function currentCrew(row: CuttingPlan, visible: (key: string) => boolean) {
  const values: CuttingRoster = {};
  for (const role of duties) {
    if (visible(role.key) && complete(row, role)) values[role.key] = [...row[role.key]!];
  }
  return values;
}

const equal = (left: Id[], right: Id[]) => left.length === right.length && left.every((id, index) => right[index] === id);

export function crewChanges(draft: CuttingFields, old: CuttingPlan | undefined, writable: (key: string) => boolean) {
  const patch: CuttingRoster = {};
  for (const role of duties) {
    const key = role.key, ids = draft[key];
    if (!writable(key) || !validMembers(ids) || (old && !complete(old, role))) continue;
    if (!equal(ids, old?.[key] ?? [])) patch[key] = [...ids];
  }
  return patch;
}

export function blockedDuty(draft: CuttingFields, old: CuttingPlan | undefined, writable: (key: string) => boolean) {
  return duties.find((role) => {
    const ids = draft[role.key];
    if (ids === undefined) return false;
    if (!validMembers(ids) || (old && !complete(old, role))) return true;
    return !equal(ids, old?.[role.key] ?? []) && !writable(role.key);
  });
}

export function hasAssignments(expected: CuttingRoster) {
  return duties.some(({ key }) => expected[key] !== undefined);
}

// 回读检查绑定的计划主键、版本、岗位及顺序。响应缺岗视为待核对，禁止重新提交。
export function matchesCrew(row: CuttingPlan | undefined, id: Id, expected: CuttingRoster, version?: number) {
  if (!row || row.id !== id || (row.status != null && row.status !== 'DRAFT') || row.version == null ||
    (version != null && row.version !== version + 1)) return false;
  return duties.every((role) => {
    const ids = expected[role.key];
    return ids === undefined || (complete(row, role) && equal(ids, row[role.key]!));
  });
}
