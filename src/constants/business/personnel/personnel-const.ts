import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
import type { PersonnelRow, Payload } from '/@/api/business/personnel/personnel-model';
import type { Visible, Values } from '/@/components/business/design/page-design';
import { displayDecimal } from '/@/lib/decimal';
import dayjs from 'dayjs';
import Decimal from 'decimal.js';

export const GRADE_DIRECTORY = 'personnel_grade';
export const SKILL_DIRECTORY = 'personnel_skill';
export const MAX_CAPACITY_DAYS = 31;
export const WEEKDAYS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'].map((label, index) => ({ label, value: index + 1 }));
const capacityInputs = ['people', 'hours', 'extraPeople', 'extraHours'] as const;
export const capacityMetrics = [
  { key: 'regularPersonHours', label: '正班人时' },
  { key: 'overtimePersonHours', label: '加班人时' },
  { key: 'personHours', label: '合计人时' },
] as const;

export type Kind = 'employee' | 'team' | 'capacity';
export interface Field {
  key: keyof PersonnelRow;
  label: string;
  kind: 'String' | 'Integer' | 'LocalDate' | 'Boolean' | 'Long' | 'BigDecimal';
  required?: boolean;
  calculated?: boolean;
  fixed?: boolean;
  max?: number;
  placeholder?: string;
}
interface Page {
  resource: 'personnelEmployee' | 'personnelTeam' | 'personnelCapacity';
  title: string;
  permission: string;
  fields: Field[];
  tableId: number;
}
export const pages: Record<Kind, Page> = {
  employee: {
    title: '业务员工',
    resource: 'personnelEmployee',
    permission: 'personnel:employee',
    tableId: TABLE_ID_CONST.BUSINESS.PERSONNEL_EMPLOYEE,
    fields: [
      { key: 'code', label: '工号', kind: 'String', max: 48, placeholder: '留空自动生成，可填旧编码' },
      { key: 'name', label: '姓名', kind: 'String', required: true, max: 64 },
      { key: 'teamId', label: '班组', kind: 'Long' },
      { key: 'positionName', label: '岗位', kind: 'String', max: 60 },
      { key: 'hireDate', label: '入职日期', kind: 'LocalDate', required: true },
      { key: 'leaveDate', label: '离职日期', kind: 'LocalDate' },
      { key: 'grade', label: '员工等级', kind: 'String', max: 32 },
      { key: 'skills', label: '擅长技能', kind: 'String', max: 256, placeholder: '按技能名称录入，多项用顿号分隔' },
      { key: 'qualityScore', label: '质量评分', kind: 'Integer', max: 100 },
      { key: 'speedScore', label: '效率评分', kind: 'Integer', max: 100 },
      { key: 'skillScore', label: '技能评分', kind: 'Integer', max: 100 },
      { key: 'totalScore', label: '综合分', kind: 'Integer', calculated: true, max: 300 },
      { key: 'remark', label: '备注', kind: 'String', max: 256 },
    ],
  },
  team: {
    title: '生产班组',
    resource: 'personnelTeam',
    permission: 'personnel:team',
    tableId: TABLE_ID_CONST.BUSINESS.PERSONNEL_TEAM,
    fields: [
      { key: 'code', label: '班组编码', kind: 'String', max: 48, placeholder: '留空自动生成，可填旧编码' },
      { key: 'name', label: '班组名称', kind: 'String', required: true, max: 64 },
      { key: 'people', label: '标准人数', kind: 'Integer', required: true, max: 100000 },
      { key: 'hours', label: '标准日工时', kind: 'BigDecimal', required: true },
      { key: 'specialty', label: '擅长部位', kind: 'String', max: 128 },
      { key: 'production', label: '生产班组', kind: 'Boolean' },
      { key: 'outsourced', label: '委外班组', kind: 'Boolean' },
      { key: 'scheduled', label: '参与排程', kind: 'Boolean' },
      { key: 'disabled', label: '停用', kind: 'Boolean' },
      { key: 'remark', label: '备注', kind: 'String', max: 256 },
    ],
  },
  capacity: {
    title: '班组日人力',
    resource: 'personnelCapacity',
    permission: 'personnel:capacity',
    tableId: TABLE_ID_CONST.BUSINESS.PERSONNEL_CAPACITY,
    fields: [
      { key: 'teamId', label: '班组', kind: 'Long', required: true, fixed: true },
      { key: 'workDate', label: '工作日期', kind: 'LocalDate', required: true, fixed: true },
      { key: 'personHours', label: '合计人时', kind: 'BigDecimal', calculated: true },
      { key: 'people', label: '基础人数', kind: 'Integer', max: 100000, placeholder: '留空取班组标准' },
      { key: 'hours', label: '每人工时', kind: 'BigDecimal', placeholder: '留空取班组标准' },
      { key: 'extraPeople', label: '增员人数', kind: 'Integer', max: 100000 },
      { key: 'extraHours', label: '每人加时', kind: 'BigDecimal' },
      { key: 'targetQty', label: '目标产量', kind: 'Integer', max: 99999999 },
      { key: 'remark', label: '备注', kind: 'String', max: 256 },
    ],
  },
};

export function payload(kind: Kind, draft: Payload, old: Payload, writable: (field: Field) => boolean) {
  const body: Payload = {};
  for (const field of pages[kind].fields) {
    const key = field.key;
    if (field.calculated || (old.id && field.fixed) || !writable(field)) continue;
    const value = draft[key];
    if (value !== old[key]) body[key as string] = value === '' || value == null ? null : value;
    if (kind === 'capacity' && !old.id && key === 'workDate' && value && draft.endDate) {
      body.endDate = draft.endDate;
      if (Array.isArray(draft.weekdays)) body.weekdays = draft.weekdays;
    }
  }
  if (old.id) {
    body.id = old.id;
    body.version = old.version;
  }
  return body;
}

export function visible(field: Field, view: (key: string) => boolean) {
  if (!view(field.key)) return false;
  if (field.key === 'totalScore') return ['skillScore', 'qualityScore', 'speedScore'].every(view);
  if (field.key === 'personHours') return capacityInputs.every(view);
  return true;
}

/** 沿用合计与四项输入的查看权。已保存记录使用当日快照，改动人数或工时后才试算新合计。 */
export function capacityHours(row: PersonnelRow | Payload, view: (key: string) => boolean, original?: Payload) {
  if (!view('personHours') || !capacityInputs.every(view)) return;
  const preview = !!original && (!original.id || capacityInputs.some((key) => row[key] !== original[key]));
  // 后端没有返回的原值不可猜测。只有新建或主动清空调整项时才按保存规则取零。
  const saved = original ?? row;
  if (saved.id && (saved.personHours == null || capacityInputs.some((key) => saved[key] == null))) return;
  const { people, hours } = row;
  const extraPeople = row.extraPeople ?? 0;
  const extraHours = row.extraHours === '' ? '0' : row.extraHours ?? '0';
  if (typeof people !== 'number' || typeof extraPeople !== 'number') return;
  if (typeof hours !== 'string' || !hours || typeof extraHours !== 'string') return;
  const workers = people + extraPeople;
  const shift = new Decimal(hours);
  const regular = shift.times(workers);
  const overtime = new Decimal(extraHours).times(workers);
  return {
    regularPersonHours: displayDecimal(regular.toString()),
    overtimePersonHours: displayDecimal(overtime.toString()),
    personHours: displayDecimal(preview ? regular.plus(overtime).toString() : row.personHours),
    preview,
    exceedsDay: shift.plus(extraHours).gt(24),
  };
}

/** 仅展开连续新建的自然日。旧日期固定，省略截止日期仍登记一天。 */
export function capacityDays(start?: string, end?: string) {
  if (!start) return 0;
  return end ? dayjs(end).diff(dayjs(start), 'day') + 1 : 1;
}

export function matchingDays(start: string | undefined, days: number, weekdays: number[]) {
  if (!start || days < 1 || days > MAX_CAPACITY_DAYS) return 0;
  const first = dayjs(start).day();
  let count = 0;
  for (let offset = 0; offset < days; offset++) {
    if (weekdays.includes((first + offset) % 7 || 7)) count++;
  }
  return count;
}

interface SkillNode {
  value: string;
  title: string;
  selectable: boolean;
  children?: SkillNode[];
}

/** 字典中的完整路径就是员工保存的技能文本，自动补出的上级只作导航。 */
export function skillTree(paths: string[]) {
  const roots: SkillNode[] = [];
  const nodes = new Map<string, SkillNode>();
  for (const path of paths) {
    const parts = path.split('/').map((name) => name.trim());
    if (parts.some((name) => !name || name.includes('、')) || path.length > 256) continue;
    let parent: SkillNode | undefined;
    let value = '';
    for (const name of parts) {
      value = value ? value + '/' + name : name;
      let node = nodes.get(value);
      if (!node) {
        node = { value, title: name, selectable: false };
        nodes.set(value, node);
        if (parent) (parent.children ??= []).push(node);
        else roots.push(node);
      }
      parent = node;
    }
    if (parent) parent.selectable = true;
  }
  return roots;
}

/** 保留手输历史资料，重复选同一路径时保持原文。 */
export function appendSkill(current: string | undefined, path: string) {
  if (!current?.trim()) return path;
  if (current.split('、').some((item) => item.trim() === path)) return current;
  return current + '、' + path;
}

/** 只使用当前获准显示的评分，不把公司扩展评分合入业务总分。 */
export function radarScores(draft: Payload, view: (key: string) => boolean, extra: Visible[], values: Values) {
  const inputs = ['qualityScore', 'speedScore', 'skillScore'];
  const scores: { label: string; score: number }[] = [];
  if (!view('totalScore') || !inputs.every(view)) return scores;
  for (const field of pages.employee.fields) {
    if (!inputs.includes(field.key)) continue;
    const score = draft[field.key];
    if (typeof score !== 'number' || !Number.isFinite(score) || score < 0 || score > 100) return [];
    scores.push({ label: field.label, score });
  }
  for (const { field } of extra) {
    if (field.kind !== 'NUMBER' || !field.active || !field.name.endsWith('评分')) continue;
    const raw = values[field.code]?.[0]?.trim();
    if (!raw) continue;
    const score = Number(raw);
    if (Number.isFinite(score) && score >= 0 && score <= 100) scores.push({ label: field.name, score });
  }
  return scores;
}
