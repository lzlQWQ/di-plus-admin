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
export const materialFields = ['materialCategoryId', 'minQty', 'maxQty', 'inspectionMethod', 'inspectionRate', 'fixedQty', 'flawStandard', 'sortOrder'] as const;
export const methods: Record<string, string> = { FULL: '全检', RATE: '比例抽检', FIXED: '定额抽检', AQL: 'AQL 抽检' };
export const methodOptions = Object.entries(methods).map(([value, desc]) => ({ value, desc }));
export const editable = ['name', 'kind', 'effectiveDate', 'customerId', 'brandId', 'categoryId', ...materialFields, 'requirement', 'tolerance', ...tiers] as const;
export const fields = ['name', 'kind', 'published', 'effectiveDate', 'customerId', 'brandId', 'categoryId', ...materialFields, 'requirement', 'tolerance', ...tiers, ...audit] as const;
export type Column = (typeof fields)[number];
export const labels: Record<Column, string> = {
  name: '方案名称',
  kind: '方案类型',
  effectiveDate: '生效日期',
  published: '发布状态',
  customerId: '适用客户',
  brandId: '适用品牌',
  categoryId: '款号分类',
  materialCategoryId: '物料分类',
  minQty: '起始数量',
  maxQty: '截止数量',
  inspectionMethod: '建议检验方式',
  inspectionRate: '抽检率（%）',
  fixedQty: '定额抽检数',
  flawStandard: '疵点标准',
  sortOrder: '排序号',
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
  if (key === 'materialCategoryId') return row.materialCategoryName || '—';
  if (key === 'inspectionMethod') return row.inspectionMethod ? methods[row.inspectionMethod] || '—' : '—';
  if (['minQty', 'maxQty', 'fixedQty', 'inspectionRate'].includes(key)) return row[key] == null ? '—' : displayDecimal(row[key]);
  if (key === 'brandId') return row.brandName || '—';
  if (key === 'categoryId') return row.categoryName || '—';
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
    (key !== 'materialCategoryId' || (user.hasPermission('material:category:query') && user.canViewField('materialCategory', 'name'))) &&
    (key !== 'brandId' || (user.hasPermission('product:brand:query') && user.canViewField('productBrand', 'name'))) &&
    (key !== 'categoryId' || (user.hasPermission('product:category:query') && user.canViewField('productCategory', 'name'))) &&
    (key !== 'customerId' || (user.hasPermission('customer:archive:query') && user.canViewField('customer', 'name')));
  const write = (key: Field, adding: boolean) =>
    can(adding ? 'add' : 'update') && view(key) &&
    (key !== 'materialCategoryId' || (user.canViewField('materialCategory', 'kindId') && user.canViewField('materialCategory', 'disabledFlag'))) &&
    user.canEditField(adding ? 'qualityPlanCreate' : resource, key);
  const publishable = (row?: QualityPlanVO) => can('publish') && view('published') && row?.published === false && !!row.id && row.version != null;
  return { can, view, write, publishable };
}

export function mandatory(kind?: PlanKind): Field[] {
  return ['name', 'kind', 'effectiveDate', ...(kind === 'AQL' ? tiers : kind ? ['requirement' as const] : [])];
}
export function applies(field: Field, kind?: PlanKind) {
  if (materialFields.some((k) => k === field)) return kind === 'FABRIC' || kind === 'ACCESSORY';
  if (field === 'brandId' || field === 'categoryId') return kind === 'FINISHED';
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
  if (source && source.kind !== kind) {
    for (const key of editable)
      if (applies(key, source.kind) && !applies(key, kind) && (!view(key) || (source[key] != null && !write(key))))
        return '切换类型需要核对并清空「' + labels[key] + '」，当前权限不足';
  }
  if (view('qualityLevel') && view('samplingLevel') && !!draft.qualityLevel !== !!draft.samplingLevel)
    return '检验水平与接收质量限需同时填写或同时清空';
  if (kind === 'FABRIC' || kind === 'ACCESSORY') {
    const method = draft.inspectionMethod;
    if (view('maxQty') && view('minQty') && draft.maxQty && (!draft.minQty || Number(draft.maxQty) < Number(draft.minQty))) return '截止数量不能低于起始数量';
    if (view('inspectionMethod')) {
      if (method === 'RATE' && view('inspectionRate') && !(Number(draft.inspectionRate) > 0 && Number(draft.inspectionRate) <= 100)) return '抽检率须大于零且不超过 100%';
      if (method === 'FIXED' && view('fixedQty') && !(Number(draft.fixedQty) > 0)) return '请填写定额抽检数';
      if (method !== 'FIXED' && draft.fixedQty != null) return '非定额抽检请清空定额抽检数';
      if (method !== 'RATE' && draft.inspectionRate != null) return '非比例抽检请清空抽检率';
      if (method === 'AQL' && (kind !== 'ACCESSORY' || (view('samplingLevel') && !draft.samplingLevel))) return 'AQL 仅适用于辅料，请填写检验水平与接收质量限';
      if (method && method !== 'AQL' && (draft.samplingLevel || draft.qualityLevel)) return '全检、比例和定额抽检请清空 AQL 等级';
    }
  }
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
