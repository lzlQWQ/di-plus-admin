import type { useUserStore } from '/@/store/modules/system/user';
import type { PlanKind, PlanFields, QualityPlanVO } from '/@/api/business/quality/plan/plan-model';
import { displayDecimal } from '/@/lib/decimal';

export const resource = 'qualityPlan';
export const kinds: Record<PlanKind, string> = { FABRIC: '面料检验', ACCESSORY: '辅料检验', FINISHED: '成品检验', AQL: 'AQL 抽检档位' };
export const kindOptions = Object.entries(kinds).map(([value, desc]) => ({ value, desc }));
export const levels = ['I', 'II', 'III'].map((value) => ({ value, desc: value }));
export const limits = ['1.0', '1.5', '2.5', '4.0', '6.5', '10'].map((value) => ({ value, desc: value }));
export const quantities = ['firstQty', 'lastQty', 'sampleQty', 'acceptLimit', 'rejectLimit'] as const;
export const tiers = ['samplingLevel', 'qualityLevel', ...quantities] as const;
export const audit = ['createBy', 'createTime', 'updateBy', 'updateTime'] as const;
export type Field = keyof PlanFields;
export const editable = ['name', 'kind', 'effectiveDate', 'customerId', 'requirement', 'tolerance', ...tiers] as const;
export const fields = ['name', 'kind', 'published', 'effectiveDate', 'customerId', 'requirement', 'tolerance', ...tiers, ...audit] as const;
export type Column = (typeof fields)[number];
export const labels: Record<Column, string> = {
  name: '方案名称',
  kind: '方案类型',
  effectiveDate: '生效日期',
  published: '发布状态',
  customerId: '适用客户',
  requirement: '检验要求',
  tolerance: '色差容限',
  samplingLevel: '检验水平',
  qualityLevel: '接收质量限',
  firstQty: '批量下限',
  lastQty: '批量上限',
  sampleQty: '应抽数',
  acceptLimit: '接收上限 Ac',
  rejectLimit: '拒收下限 Re',
  createBy: '创建人',
  createTime: '创建时间',
  updateBy: '更新人',
  updateTime: '更新时间',
};
export function display(row: Partial<QualityPlanVO>, key: Column) {
  if (key === 'kind') return (row.kind && kinds[row.kind]) || '—';
  if (key === 'published') return row.published === true ? '已发布' : row.published === false ? '草稿' : '—';
  if (key === 'customerId') return row.customerName || '—';
  if (key === 'createBy' || key === 'updateBy') return row[key === 'createBy' ? 'createByName' : 'updateByName'] || '—';
  if (key === 'tolerance') return row.tolerance == null ? '—' : displayDecimal(row.tolerance);
  if (key === 'createTime' || key === 'updateTime') return row[key]?.replace('T', ' ') || '—';
  return String(row[key] ?? '—');
}

type Access = Pick<ReturnType<typeof useUserStore>, 'hasPermission' | 'canEditField' | 'canViewField' | 'permissionsReady'>;
export function planAccess(user: Access) {
  const can = (action: string) => user.permissionsReady && user.hasPermission('quality:plan:query') && user.hasPermission('quality:plan:' + action);
  const view = (key: string) =>
    can('query') &&
    user.canViewField(resource, key) &&
    (key !== 'customerId' || (user.hasPermission('customer:archive:query') && user.canViewField('customer', 'name')));
  const write = (key: Field, adding: boolean) =>
    can(adding ? 'add' : 'update') && view(key) && user.canEditField(adding ? 'qualityPlanCreate' : resource, key);
  const publishable = (row?: QualityPlanVO) => can('publish') && view('published') && row?.published === false && !!row.id && row.version != null;
  return { can, view, write, publishable };
}

export function mandatory(kind?: PlanKind): Field[] {
  return ['name', 'kind', 'effectiveDate', ...(kind === 'AQL' ? tiers : kind ? ['requirement' as const] : [])];
}
export function applies(field: Field, kind?: PlanKind) {
  if (field === 'customerId' || field === 'tolerance') return kind !== 'AQL';
  if (quantities.some((k) => field === k)) return kind === 'AQL';
  return true;
}
function normalized(value: unknown) {
  return typeof value === 'string' ? value.trim() || null : value ?? null;
}
// 切换类型时保留界面输入以便切回。保存只显式清空原记录上有权修改的冲突字段。
export function changes(draft: PlanFields, source: PlanFields | undefined, write: (field: Field) => boolean): PlanFields {
  const patch: PlanFields = {};
  for (const key of editable) {
    if (!write(key)) continue;
    const value = applies(key, draft.kind) ? normalized(draft[key]) : null;
    if (value !== normalized(source?.[key])) Object.assign(patch, { [key]: value });
  }
  return patch;
}
export function issue(draft: PlanFields, source: PlanFields | undefined, view: (key: Field) => boolean, write: (key: Field) => boolean) {
  const kind = draft.kind;
  for (const key of mandatory(kind)) {
    if (!source && !write(key)) return '缺少必填字段「' + labels[key] + '」的新增权限';
    if (view(key) && normalized(draft[key]) == null) return '请填写' + labels[key];
  }
  if (!kind || !kinds[kind]) return '请选择方案类型';
  if (source && (source.kind === 'AQL') !== (kind === 'AQL')) {
    for (const key of editable)
      if (!applies(key, kind) && (!view(key) || (source[key] != null && !write(key))))
        return '切换类型需要核对并清空「' + labels[key] + '」，当前权限不足';
  }
  if (view('qualityLevel') && view('samplingLevel') && !!draft.qualityLevel !== !!draft.samplingLevel)
    return '检验水平与接收质量限需同时填写或同时清空';
  if (kind !== 'AQL') {
    if (view('tolerance') && draft.tolerance != null && !/^\d{1,8}(?:\.\d{1,6})?$/.test(draft.tolerance))
      return '色差容限须为非负数，整数最多 8 位，小数最多 6 位';
    return;
  }
  for (const key of quantities) {
    if (!view(key)) continue;
    const value = draft[key];
    const min = key === 'acceptLimit' ? 0 : key === 'firstQty' || key === 'lastQty' ? 2 : 1;
    const max = key === 'acceptLimit' ? 99999998 : 99999999;
    if (value == null || !Number.isInteger(value) || value < min || value > max) return labels[key] + '须为 ' + min + ' 到 ' + max + ' 的整数';
  }
  const { firstQty: first, lastQty: last, sampleQty: sample, acceptLimit: ac, rejectLimit: re } = draft;
  if (first != null && (first < 2 || (last != null && first > last))) return '批量下限至少为 2，且不能超过批量上限';
  if (first != null && sample != null && sample > first) return '应抽数不能超过批量下限';
  if (re != null && sample != null && re > sample) return '拒收下限不能超过应抽数';
  if (re != null && ac != null && re !== ac + 1) return '拒收下限 Re 应为接收上限 Ac 加 1';
}
export function uncertain(error: unknown) {
  const e = error as { data?: { code?: number }; response?: { status?: number } };
  return e?.data?.code === 30004 || e?.data?.code === 30038 || (e?.data?.code == null && e?.response?.status !== 403);
}
