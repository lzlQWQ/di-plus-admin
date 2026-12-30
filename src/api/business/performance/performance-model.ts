import type { Id } from '/@/types/id';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import { displayDecimal } from '/@/lib/decimal';

export type Domain = 'rule' | 'account';
export type Resource = 'performanceRule' | 'performanceAccount';
export type Mode = 'add' | 'generate' | 'close' | 'update' | 'batchAdd' | 'batchGenerate';
export const batchLimit = 100;
export type Tab = 'page' | 'pending' | 'deleted';
export type Command = 'approve' | 'unapprove' | 'remove' | 'reopen';
export const actions = { approve: '审核', unapprove: '撤审', remove: '删除', reopen: '恢复' };
export const kinds = { POSITION: '岗位绩效', TENURE: '工龄奖', TASK: '节点绩效', BONUS: '额外奖励' };
export const states = { DRAFT: '草稿', APPROVED: '已审核', CLOSED: '已关单', RELEASED: '已恢复', VOID: '已删除' };
export type Kind = keyof typeof kinds;
export interface Query extends PageParamModel {
  keyword?: string;
  kind?: Kind;
  period?: string | null;
  bonusTerm?: number | null;
  status?: keyof typeof states;
  extensionFilter?: string;
}
export interface Row {
  id: Id;
  version: number;
  extensions?: Record<string, string[]>;
  employeeName?: string;
  taskNumber?: string;
  title?: string;
  createByName?: string;
  updateByName?: string;
  approvedByName?: string;
  number?: string;
  kind?: Kind;
  taskId?: Id;
  productionNo?: string;
  completedAt?: string;
  employeeId?: Id;
  position?: string;
  period?: string;
  bonusTerm?: number;
  hours?: string;
  grade?: string;
  baseAmount?: string;
  classRate?: string;
  adjustRate?: string;
  closeReason?: string;
  includeTenure?: boolean;
  tenureYears?: number;
  tenureAmount?: string;
  trainingBonusDays?: number;
  nightSubsidyDays?: number;
  mealOrders?: number;
  mealUses?: number;
  technicalAward?: string;
  responsibilityBonus?: string;
  performanceBonus?: string;
  waterElec?: string;
  otherAddPrice?: string;
  otherAddDesc?: string;
  otherReducePrice?: string;
  otherReduceDesc?: string;
  socialSecurity?: string;
  actualAmount?: string;
  remark?: string;
  status?: keyof typeof states;
  approvedBy?: Id;
  approvedAt?: string;
  createBy?: Id;
  createTime?: string;
  updateBy?: Id;
  updateTime?: string;
  minHours?: string;
  maxHours?: string;
  firstMoney?: string;
  nextMoney?: string;
  enabled?: boolean;
}
export const labels = {
  number: '核算单号',
  kind: '类型',
  taskId: '来源任务',
  productionNo: '生产单号',
  completedAt: '完成时间',
  employeeId: '员工',
  position: '岗位',
  period: '核算月份',
  bonusTerm: '奖励期次',
  hours: '款号工时（小时）',
  grade: '绩效等级',
  baseAmount: '绩效基数',
  classRate: '订单类别比例（%）',
  adjustRate: '调整比例（%）',
  closeReason: '关单原因',
  includeTenure: '计入工龄奖',
  tenureYears: '整年工龄',
  tenureAmount: '工龄奖',
  trainingBonusDays: '培训天数',
  nightSubsidyDays: '夜班天数',
  mealOrders: '报餐次数',
  mealUses: '用餐次数',
  technicalAward: 'E级技术奖',
  responsibilityBonus: '责任奖金',
  performanceBonus: '绩效奖金',
  waterElec: '水电费',
  otherAddPrice: '特殊加款',
  otherAddDesc: '加款说明',
  otherReducePrice: '特殊减款',
  otherReduceDesc: '减款说明',
  socialSecurity: '社保',
  actualAmount: '实得金额',
  remark: '备注',
  status: '状态',
  approvedBy: '审核人',
  approvedAt: '审核时间',
  createBy: '创建人',
  createTime: '创建时间',
  updateBy: '更新人',
  updateTime: '更新时间',
  minHours: '工时起点（小时）',
  maxHours: '工时终点（小时）',
  firstMoney: '满一年奖金',
  nextMoney: '逐年增加',
  enabled: '启用',
  title: '任务名称',
} as const;
export const types = {
  number: '64',
  kind: '16',
  taskId: 'L',
  productionNo: '80',
  completedAt: 'D',
  employeeId: 'L',
  position: '80',
  period: '7',
  bonusTerm: 'I',
  hours: 'H',
  grade: '40',
  baseAmount: 'M',
  classRate: 'P',
  adjustRate: 'P',
  closeReason: '300',
  includeTenure: 'B',
  tenureYears: 'I',
  tenureAmount: 'M',
  trainingBonusDays: 'I',
  nightSubsidyDays: 'I',
  mealOrders: 'I',
  mealUses: 'I',
  technicalAward: 'M',
  responsibilityBonus: 'M',
  performanceBonus: 'M',
  waterElec: 'M',
  otherAddPrice: 'M',
  otherAddDesc: '300',
  otherReducePrice: 'M',
  otherReduceDesc: '300',
  socialSecurity: 'M',
  actualAmount: 'S',
  remark: '500',
  status: '16',
  approvedBy: 'L',
  approvedAt: 'D',
  createBy: 'L',
  createTime: 'D',
  updateBy: 'L',
  updateTime: 'D',
  minHours: 'H',
  maxHours: 'H',
  firstMoney: 'M',
  nextMoney: 'M',
  enabled: 'B',
} as const;

export type Field = keyof typeof types;
export const aliases: Partial<Record<Field, keyof Row>> = {
  employeeId: 'employeeName',
  taskId: 'taskNumber',
  createBy: 'createByName',
  updateBy: 'updateByName',
  approvedBy: 'approvedByName',
};
export const columns: Record<Domain, Field[]> = {
  account: [
    'number',
    'kind',
    'taskId',
    'productionNo',
    'completedAt',
    'employeeId',
    'position',
    'period',
    'bonusTerm',
    'hours',
    'grade',
    'baseAmount',
    'classRate',
    'adjustRate',
    'closeReason',
    'includeTenure',
    'tenureYears',
    'tenureAmount',
    'trainingBonusDays',
    'nightSubsidyDays',
    'mealOrders',
    'mealUses',
    'technicalAward',
    'responsibilityBonus',
    'performanceBonus',
    'waterElec',
    'otherAddPrice',
    'otherAddDesc',
    'otherReducePrice',
    'otherReduceDesc',
    'socialSecurity',
    'actualAmount',
    'remark',
    'status',
    'approvedBy',
    'approvedAt',
    'createBy',
    'createTime',
    'updateBy',
    'updateTime',
  ],
  rule: [
    'kind',
    'position',
    'grade',
    'minHours',
    'maxHours',
    'baseAmount',
    'firstMoney',
    'nextMoney',
    'enabled',
    'remark',
    'status',
    'approvedBy',
    'approvedAt',
    'createBy',
    'createTime',
    'updateBy',
    'updateTime',
  ],
};
export const headerKeys: Record<Domain, string[]> = {
  account: ['number', 'kind', 'period', 'bonusTerm', 'actualAmount', 'status', 'remark', 'createTime', 'productionNo', 'adjustRate', 'completedAt'],
  rule: ['kind', 'position', 'grade', 'minHours', 'maxHours', 'baseAmount', 'firstMoney', 'nextMoney', 'status', 'remark', 'createTime', 'enabled'],
};
export const visibleValues = (key: string, value: unknown) => {
  if (value == null || value === '') return '—';
  if (key === 'kind') return kinds[value as Kind] ?? '—';
  if (key === 'status') return states[value as keyof typeof states] ?? '—';
  if (typeof value === 'boolean') return value ? '是' : '否';
  if (['M', 'P', 'H', 'S'].includes(types[key as Field])) return displayDecimal(value);
  return value;
};
export const required: Record<Kind | 'CLOSE', Field[]> = {
  POSITION: ['kind', 'position', 'grade', 'minHours', 'maxHours', 'baseAmount', 'enabled'],
  TENURE: ['kind', 'position', 'firstMoney', 'nextMoney', 'enabled'],
  TASK: ['taskId', 'employeeId', 'classRate'],
  BONUS: ['employeeId', 'period'],
  CLOSE: ['taskId', 'closeReason'],
};
const bonusFields: Field[] = [
  'includeTenure',
  'trainingBonusDays',
  'nightSubsidyDays',
  'mealOrders',
  'mealUses',
  'technicalAward',
  'responsibilityBonus',
  'performanceBonus',
  'waterElec',
  'otherAddPrice',
  'otherAddDesc',
  'otherReducePrice',
  'otherReduceDesc',
  'socialSecurity',
  'remark',
];
export function writeKeys(kind: Kind | 'CLOSE', create: boolean): Field[] {
  if (kind === 'TASK') return create ? [...required.TASK, 'adjustRate', 'remark'] : ['adjustRate', 'remark'];
  if (kind === 'CLOSE') return create ? required.CLOSE : [];
  if (kind === 'BONUS') return create ? [...required.BONUS, 'bonusTerm', ...bonusFields] : bonusFields;
  return [...required[kind].filter((k) => create || k !== 'kind'), 'remark'];
}
export function patch(kind: Kind | 'CLOSE', draft: Partial<Row>, old: Row | undefined, write: (k: Field) => boolean) {
  const body: Record<string, unknown> = old ? { id: old.id, version: old.version } : {};
  for (const key of writeKeys(kind, !old)) {
    if (!write(key)) continue;
    const current = draft[key],
      before = old?.[key];
    if (current === before || ((current == null || current === '') && (before == null || before === ''))) continue;
    body[key] = current == null || current === '' ? null : current;
  }
  return body;
}
export function batchRows(body: Record<string, unknown>, employees: Id[], tasks: Row[]) {
  return tasks.length
    ? tasks.map(({ id, version }) => ({ ...body, taskId: id, taskVersion: version }))
    : employees.map((employeeId) => ({ ...body, employeeId }));
}
export function allowed(domain: Domain, action: Command, state?: Row['status']) {
  return (
    !!state &&
    (action === 'approve'
      ? state === 'DRAFT'
      : action === 'unapprove'
      ? state === 'APPROVED'
      : domain === 'account' && (action === 'remove' ? state === 'DRAFT' : state === 'CLOSED'))
  );
}
