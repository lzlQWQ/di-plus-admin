import type { Id } from '/@/types/id';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { Values } from '/@/components/business/design/page-design';
import Decimal from 'decimal.js';

export interface RuleQuery extends PageParamModel {
  name?: string;
  scope?: string;
  extensionFilter?: string;
}

export interface RuleItem {
  code?: string;
  center?: 'DEV' | 'SUPPLY';
  name?: string;
  description?: string;
  sort?: number | null;
  weight?: string | null;
  required?: boolean;
}
export interface RuleGrade {
  grade?: string;
  total?: string | null;
  dev?: string | null;
  supply?: string | null;
}
export interface RuleInput {
  name?: string;
  scope?: string;
  effectiveDate?: string | null;
  devWeight?: string | null;
  supplyWeight?: string | null;
  minCoverage?: string | null;
  items?: RuleItem[];
  grades?: RuleGrade[];
  extensions?: Values;
}
export interface RuleVO extends RuleInput {
  id: Id;
  version: number;
  versionNo?: number;
  status?: 'DRAFT' | 'ACTIVE' | 'ARCHIVED';
  reason?: string;
  createTime?: string;
  publishedTime?: string;
  affected?: number;
  upgraded?: number;
  downgraded?: number;
  suspended?: number;
  samples?: { relationId: Id; oldGrade?: string; newGrade?: string; reason?: string }[];
  simulation?: {
    devScore?: string;
    supplyScore?: string;
    totalScore?: string;
    devCoverage?: string;
    supplyCoverage?: string;
    autoGrade?: string;
    effectiveGrade?: string;
    reason?: string;
    source?: string;
  };
}
export interface RuleAction {
  id: Id;
  version: number;
  reason: string;
  scores?: Record<string, string>;
}
export const switchLabels = {
  material: '物料选商',
  purchase: '采购选商',
  strict: '选商校验方式',
  bid: '内部询价',
  bidReminder: '报价截止提醒',
  bidDraft: '允许定标时转采购价草稿',
  reviewKeep: '保持原评分',
  reviewBatchKeep: '批量保持原评分',
  reviewReminder: '评估提醒',
  reviewScan: '自动补查到期评估',
  reconciliation: '对账任务',
};
export const settingLabels = {
  devDepartmentId: '开发中心部门',
  devIncludeChildren: '开发含下级部门',
  devScorerIds: '开发预览人员（选填）',
  devApproverId: '开发评分审批人',
  supplyDepartmentId: '供应链中心部门',
  supplyIncludeChildren: '供应链含下级部门',
  supplyScorerIds: '供应链预览人员（选填）',
  supplyApproverId: '供应链评分审批人',
  firstDirectorId: '供应链总监',
  secondDirectorId: '设计总监',
  successorId: '接手人',
  reviewMode: '评估周期',
  reviewDueDays: '评估期限（天）',
};
export type SwitchKey = keyof typeof switchLabels;
export type SettingKey = keyof typeof settingLabels;
export function canViewSetting(user: { canViewField(resource: string, key: string): boolean; hasPermission(code: string): boolean }, key: string) {
  if (!user.canViewField('srmRules', key)) return false;
  if (key.endsWith('DepartmentId')) return user.hasPermission('system:department:query');
  if (/(ScorerIds|ApproverId|DirectorId|financeId|successorId)$/.test(key))
    return user.hasPermission('system:user:query') && user.canViewField('systemUser', 'realName');
  return true;
}
export interface ApprovalRoute {
  center: 'DEV' | 'SUPPLY';
  scorerId: Id;
  scorerName: string;
  approverName?: string;
  reason?: string;
}
export type Settings = Partial<Record<SwitchKey, boolean>> & {
  /** 由服务端核验环境和当前身份，只读。 */
  adminTrial?: boolean;
  routes?: ApprovalRoute[];
  id?: Id;
  version: number;
  reason?: string;
  devDepartmentId?: Id | null;
  supplyDepartmentId?: Id | null;
  devIncludeChildren?: boolean;
  supplyIncludeChildren?: boolean;
  /** 仅用于预览审批路径。评分权限按公司设置的中心部门及下级范围核对。 */
  devScorerIds?: Id[];
  supplyScorerIds?: Id[];
  devApproverId?: Id | null;
  supplyApproverId?: Id | null;
  firstDirectorId?: Id | null;
  secondDirectorId?: Id | null;
  /** 旧流程配置，仅兼容读取，不参与新单路由和配置差异。 */
  financeId?: Id | null;
  relationDual?: boolean;
  successorId?: Id | null;
  reviewMode?: string;
  reviewDueDays?: number | null;
};

export function settingsPatch(original: Settings, draft: Settings, switches: boolean, writable: (key: SettingKey | SwitchKey) => boolean) {
  const keys = Object.keys(switches ? switchLabels : settingLabels) as (SettingKey | SwitchKey)[];
  const normalize = (value: Settings[keyof Settings]) => (Array.isArray(value) ? [...value].sort() : value ?? null);
  const changed = keys.filter((key) => writable(key) && JSON.stringify(normalize(original[key])) !== JSON.stringify(normalize(draft[key])));
  if (!changed.length) return;
  return {
    id: original.id,
    version: original.version,
    reason: draft.reason?.trim(),
    ...Object.fromEntries(changed.map((key) => [key, draft[key] ?? (key.endsWith('Ids') ? [] : null)])),
  };
}

export const itemLabels = {
  code: '项目编码',
  center: '评分中心',
  name: '项目名称',
  description: '评分标准',
  sort: '排序',
  weight: '项目权重',
  required: '必填',
};
export const gradeLabels = { grade: '等级', total: '综合下限', dev: '开发下限', supply: '供应链下限' };
export const ruleLabels = {
  name: '规则名称',
  scope: '适用范围',
  effectiveDate: '生效日期',
  devWeight: '开发权重',
  supplyWeight: '供应链权重',
  minCoverage: '供应链最低覆盖率',
  items: '评分项目',
  grades: '等级门槛',
};
export function missingRuleFields(writable: (resource: string, field: string) => boolean) {
  return [
    ['srmRules', ruleLabels],
    ['srmRuleItem', itemLabels],
    ['srmRuleGrade', gradeLabels],
  ].flatMap(([resource, fields]) =>
    Object.entries(fields)
      .filter(([field]) => !writable(resource as string, field))
      .map(([, label]) => label)
  );
}

// 建议模板仅用于新建。最低覆盖率须由配置人明确填写。
const template: [string, string, string, string][] = [
  ['ypjq', '样品交期', '30', '打样周期、准时交付和交期稳定性'],
  ['sjjg', '价格（设计）', '15', '同规格同工艺报价、价格稳定性、空差率'],
  ['pz', '品质', '35', '样品合格率、批次稳定性、品控和返样改善'],
  ['kfnl', '开发能力', '20', '速度、准确性、工艺实现、创新与量产转化'],
  ['zl', '质量', '33', '大货合格率、批次稳定性、返工和改善'],
  ['jq', '交期', '27', '周期、准时率、足量交付和稳定性'],
  ['scjg', '价格（生产）', '15', '同规格工艺和数量的报价、稳定性、生产损耗与空差率'],
  ['cnbz', '产能保障', '10', '可兑现产能、扩产和旺季供货'],
  ['xyph', '响应与配合', '8', '沟通、响应、解决问题和责任承担'],
  ['sclhx', '生产灵活性', '7', '起订量、小批量补单、急单和订单调整'],
];
export function suggestedRule(): RuleInput {
  return {
    devWeight: '50',
    supplyWeight: '50',
    items: template.map(([code, name, weight, description], index) => ({
      code,
      name,
      weight,
      description,
      center: index < 4 ? 'DEV' : 'SUPPLY',
      sort: index + 1,
      required: index < 4,
    })),
    grades: ['S', 'A', 'B', 'C', 'D', 'E'].map((grade, i) => ({
      grade,
      total: i === 5 ? '0' : String(9 - i),
      dev: i === 5 ? '0' : String(8 - i),
      supply: i === 5 ? '0' : String(8.5 - i),
    })),
  };
}

export function rulePayload(rule: RuleInput): RuleInput {
  const { name, scope, effectiveDate, devWeight, supplyWeight, minCoverage } = rule;
  return {
    name: name?.trim(),
    scope,
    effectiveDate,
    devWeight,
    supplyWeight,
    minCoverage,
    items: rule.items?.map(({ code, center, name, description, sort, weight, required }) => ({
      code,
      center,
      name: name?.trim(),
      description: description?.trim(),
      sort,
      weight,
      required,
    })),
    grades: rule.grades?.map(({ grade, total, dev, supply }) => ({ grade, total, dev, supply })),
  };
}
const inRange = (value: string | null | undefined, max: number) => value != null && /^\d+(?:\.\d{1,2})?$/.test(value) && new Decimal(value).lte(max);
export function weightSum(values: (string | null | undefined)[]) {
  if (!values.length || !values.every((value) => inRange(value, 100))) return;
  return Decimal.sum(...(values as string[])).toString();
}
export function ruleIssue(rule: RuleInput) {
  const basic = '规则版本',
    items = '评分项目',
    grades = '等级门槛';
  if (!rule.name?.trim() || !rule.scope || !rule.effectiveDate) return [basic, '请填写规则名称、适用范围和生效日期'];
  if (weightSum([rule.devWeight, rule.supplyWeight]) !== '100') return [basic, '两个中心的权重须各在 0 至 100 之间，最多两位小数，合计 100%'];
  if (!inRange(rule.minCoverage, 100)) return [basic, '请填写供应链最低覆盖率，范围 0 至 100，最多两位小数'];
  if (rule.items?.length !== template.length) return [items, '评分项目不完整'];
  for (const row of rule.items) {
    if (
      !row.name?.trim() ||
      !row.description?.trim() ||
      !Number.isInteger(row.sort) ||
      !row.sort ||
      row.sort < 1 ||
      row.sort > 999 ||
      typeof row.required !== 'boolean' ||
      (row.center === 'DEV' && !row.required)
    )
      return [items, '请核对 ' + row.code + ' 的名称、评分标准、排序（1 至 999）及必填设置'];
  }
  for (const center of ['DEV', 'SUPPLY']) {
    if (weightSum(rule.items.filter((row) => row.center === center).map((row) => row.weight)) !== '100')
      return [items, (center === 'DEV' ? '开发' : '供应链') + '各项权重须在 0 至 100 之间，最多两位小数，合计 100%'];
  }
  if (rule.grades?.length !== 6) return [grades, '等级门槛不完整'];
  for (const [index, row] of rule.grades.entries()) {
    const prev = rule.grades[index - 1];
    for (const field of ['total', 'dev', 'supply'] as const) {
      const value = row[field];
      if (!inRange(value, 10)) return [grades, row.grade + ' 级下限须在 0 至 10 之间，最多两位小数'];
      const diff = prev ? new Decimal(value!).cmp(prev[field]!) : -1;
      if (diff > 0 || (diff === 0 && field === 'total')) return [grades, row.grade + ' 级综合下限须低于上一档，部门下限不得高于上一档'];
      if (row.grade === 'E' && !new Decimal(value!).isZero()) return [grades, 'E 级三个下限必须为零'];
    }
  }
}

export function scoreIssue(scores: Record<string, string | null | undefined>) {
  return Object.values(scores).some((value) => value != null && value !== '' && (!/^\d+(?:\.\d)?$/.test(value) || new Decimal(value).gt(10)));
}
