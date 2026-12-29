import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
import type { PersonnelRow, Payload } from '/@/api/business/personnel/personnel-model';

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
      { key: 'people', label: '基础人数', kind: 'Integer', max: 100000, placeholder: '留空取班组标准' },
      { key: 'hours', label: '每人工时', kind: 'BigDecimal', placeholder: '留空取班组标准' },
      { key: 'extraPeople', label: '增员人数', kind: 'Integer', max: 100000 },
      { key: 'extraHours', label: '每人加时', kind: 'BigDecimal' },
      { key: 'targetQty', label: '目标产量', kind: 'Integer', max: 99999999 },
      { key: 'personHours', label: '合计人时', kind: 'BigDecimal', calculated: true },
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
  if (field.key === 'personHours') return ['hours', 'people', 'extraHours', 'extraPeople'].every(view);
  return true;
}
