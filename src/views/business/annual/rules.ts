import type { Draft, Key, Kind, Line, LineInput, Plan, PlanInput, Transition } from '/@/api/business/annual/annual-model';
import { statuses } from '/@/constants/business/annual/annual-const';
import type { Id } from '/@/types/id';

export const labels = {
  number: '单号', name: '企划名称', productYear: '年度', seasonId: '季节', brand: '品牌', planId: '年度企划',
  status: '状态', remark: '备注', lines: '明细', seriesId: '系列', middleId: '中类', categoryId: '小类',
  quantity: '企划款数', remaining: '待分配款数', allocated: '已分配款数', waveId: '波段', genderId: '性别',
  listingMonth: '上市月份', theme: '企划主题', targetCost: '目标成本', tagPrice: '吊牌价', lineRemark: '明细备注',
  quotaId: '企划额度行', designerId: '设计师', itemName: '企划款名', styleId: '生成款号', projectName: '项目名称',
  approvedTime: '审核时间', createTime: '创建时间', updateTime: '更新时间',
};
export type Field = keyof typeof labels;
export const audit = ['approvedTime', 'createTime', 'updateTime'] as const;
export const pending: Record<Transition, string> = { approve: '审核', unapprove: '撤销审核', void: '作废' };
export const header = (kind: Kind): Field[] => kind === 'plan'
  ? ['number', 'name', 'productYear', 'seasonId', 'brand', 'status', 'remark', ...audit]
  : ['number', 'planId', 'status', 'remark', ...audit];
export const details = (kind: Kind): Field[] => kind === 'plan'
  ? ['seriesId', 'middleId', 'categoryId', 'quantity', 'allocated', 'remaining', 'genderId', 'waveId', 'listingMonth',
    'theme', 'tagPrice', 'targetCost', 'lineRemark']
  : ['quotaId', 'designerId', 'itemName', 'projectName', 'styleId', 'lineRemark'];
export const mandatory = (kind: Kind): Field[] => kind === 'plan'
  ? ['seriesId', 'middleId', 'categoryId', 'quantity'] : ['quotaId', 'designerId', 'itemName'];
export const isId = (value: unknown): value is Id => typeof value === 'string' && /^[1-9]\d*$/.test(value);
type Writable = (key: Field) => boolean;
export interface Rights {
  permissionsReady: boolean;
  hasPermission: (key: string) => boolean;
  canViewField: (resource: string, key: string) => boolean;
  canEditField: (resource: string, key: string) => boolean;
}

export function access(user: Rights, kind: Kind) {
  const plan = kind === 'plan';
  const resource = plan ? 'annualPlan' : 'annualAllocation';
  const title = plan ? '年度企划' : '企划分配';
  const prefix = 'annual:' + kind + ':';
  const can = (action: string) => user.permissionsReady && user.hasPermission('annual:plan:query') &&
    user.hasPermission(prefix + 'query') && user.hasPermission(prefix + action) &&
    (plan || (user.canViewField('annualPlan', 'number') && user.canViewField(resource, 'planId')));
  // 分配可按已授权的企划单号查阅。只在能核对审核状态时展示已审企划候选。
  const canChoosePlan = () => !plan && can('query') && user.canViewField('annualPlan', 'status');
  const canLoadQuotas = () => canChoosePlan() && user.canViewField('annualPlan', 'lines') &&
    user.canViewField(resource, 'lines') && user.canViewField(resource, 'quotaId');
  const view = (key: Field) => can('query') && user.canViewField(resource, key);
  const write = (key: Field, row?: Plan) => view(key) && can(row ? 'update' : 'add') &&
    user.canEditField(resource + (row ? '' : 'Create'), key) && (!row || (row.status === 'DRAFT' && view('status') && key !== 'planId')) &&
    !['status', 'number', 'allocated', 'remaining', 'styleId', ...audit].includes(key);
  const source = (module: string, permission: string, ...keys: string[]) =>
    user.hasPermission(permission + ':query') && keys.every((key) => user.canViewField(module, key));
  const usable = () => source('productItem', 'product:item', 'seriesId', 'productYear', 'seasonId') &&
    source('productCategory', 'product:category', 'name', 'parentId') &&
    source('annualPlan', 'annual:plan', 'productYear', 'seasonId', 'lines', 'seriesId', 'middleId', 'categoryId', 'quantity') &&
    (plan || (canChoosePlan() && source('systemUser', 'system:user', 'realName') &&
      (['lines', 'quotaId', 'designerId', 'itemName'] as const).every(view)));
  const add = () => usable() && view('status') && write('lines') && mandatory(kind).every((key) => write(key)) &&
    (plan ? write('name') && write('seasonId') && write('productYear') : write('planId'));
  const permitted = (action: Transition | 'update' | 'generate', row?: Plan | null) => {
    if (!row?.id || !Number.isSafeInteger(row.version) || !can(action) || !view('status')) return false;
    if (action === 'unapprove') return row.status === 'APPROVED';
    if (action === 'generate') return !plan && row.status === 'APPROVED' && usable() && view('styleId') &&
      user.canEditField(resource, 'lines') && user.hasPermission('product:item:add') &&
      source('productItem', 'product:item', 'code', 'name', 'designFlag', 'designer', 'categoryId') &&
      ['name', 'categoryId', 'designer', 'productYear', 'seasonId', 'seriesId'].every((key) => user.canEditField('productItem', key)) &&
      (['lines', 'quotaId', 'designerId', 'itemName'] as const).every(view) && !!row.lines?.length &&
      row.lines.every((line) => isId(line.id) && isId(line.designerId) && isId(line.quotaId) && !line.styleId);
    return row.status === 'DRAFT' && (action === 'void' || usable());
  };
  return { can, view, write, permitted, add, resource, title, prefix, canChoosePlan, canLoadQuotas } as const;
}

export function display(row: Draft | Line, key: Field): string {
  const data = row as Record<string, unknown>;
  if (key === 'status') return statuses.find((item) => item.value === data.status)?.desc ?? '—';
  const result = data[key.endsWith('Id') ? key + 'Label' : key];
  return result === undefined || result === null || result === '' ? '—' : String(result);
}

/** 原批次属于已占用量。预览只扣除编辑后新增的本批名额，没有授权统计时不得推算。 */
export function capacity(rows: Line[], quotas: Line[], previous: Line[] = []) {
  const count = (all: Line[], key: Id) => all.filter((row) => row.quotaId === key).length;
  return quotas.flatMap((quota, index) => {
    if (!quota.id || !quota.seriesIdLabel || !quota.middleIdLabel || !quota.categoryIdLabel) return [];
    const label = [quota.seriesIdLabel, quota.middleIdLabel, quota.categoryIdLabel].join(' / ');
    const was = count(previous, quota.id);
    const current = count(rows, quota.id);
    const left = typeof quota.remaining === 'number' ? quota.remaining + was - current : undefined;
    return [{ value: quota.id, label: String(index + 1) + ' · ' + label, current, left, quota }];
  });
}

export function validate(kind: Kind, draft: Draft, old: Plan | undefined, quotas: Line[], writable: Writable) {
  const rows = draft.lines ?? [];
  if (!old || writable('lines')) {
    if (!rows.length) return '请先添加明细';
    if (rows.length > (kind === 'plan' ? 500 : 50)) return kind === 'plan' ? '每张企划最多五百行' : '每批最多五十款，请分批分配';
  }
  if (kind === 'plan') {
    if (writable('name') && !draft.name?.trim()) return '请填写企划名称';
    if (writable('productYear') && !/^[1-9]\d{3}$/.test(String(draft.productYear))) return '请选择年度';
    if (writable('seasonId') && !isId(draft.seasonId)) return '请选择季节';
  } else if (!old && (!isId(draft.planId) || !Number.isSafeInteger(draft.planVersion))) return '请选择已审核的年度企划';
  const lookup = capacity(rows, quotas, old?.lines);
  for (const [index, row] of rows.entries()) {
    const prefix = '第 ' + (index + 1) + ' 行';
    if (kind === 'plan') {
      if (!isId(row.seriesId) || !isId(row.middleId) || !isId(row.categoryId) || row.categoryId === row.middleId) return prefix + '请核对系列和中小类';
      if (!Number.isSafeInteger(row.quantity) || !row.quantity || row.quantity < 1 || row.quantity > 99999) return prefix + '请填写有效款数';
      if (row.listingMonth != null && (!Number.isSafeInteger(row.listingMonth) || row.listingMonth < 1 || row.listingMonth > 12)) return prefix + '请核对上市月份';
      for (const amount of [row.targetCost, row.tagPrice]) {
        if (amount != null && amount !== '' && !/^\d{1,14}(?:\.\d{1,4})?$/.test(String(amount))) return prefix + '金额必须非负且最多四位小数';
      }
    } else {
      const selected = lookup.find((line) => line.value === row.quotaId);
      if (!selected || !isId(row.designerId) || !row.itemName?.trim()) return prefix + '请核对额度行、设计师和企划款名';
      if (selected.left != null && selected.left < 0) return prefix + '分配超过可用款数，请重新核对';
    }
  }
}

export function mayRemove(kind: Kind, row: Line, writable: Writable) {
  const allowed = details(kind).filter((key) => !['styleId', 'allocated', 'remaining'].includes(key));
  return writable('lines') && !row.styleId && (!row.id || allowed.every((key) =>
    (row[key as keyof Line] == null && !mandatory(kind).includes(key)) || writable(key)));
}

/** 只投递用户明确修改且获准的值。行主键与人员、系列等关联资料的主键绝不替代。 */
export function changes(kind: Kind, draft: Draft, old: Plan | undefined, writable: Writable, changed: boolean): PlanInput {
  const output: PlanInput = {};
  if (kind === 'plan') {
    if (writable('name') && draft.name !== old?.name) output.name = draft.name?.trim() ?? '';
    if (writable('brand') && draft.brand !== old?.brand) output.brand = draft.brand?.trim() ?? '';
    if (writable('productYear') && draft.productYear !== old?.productYear) output.productYear = draft.productYear;
    if (writable('seasonId') && (draft.confirmed || draft.seasonId !== old?.seasonId)) output.seasonId = draft.seasonId;
  } else if (!old && writable('planId')) {
    output.planId = draft.planId;
    output.planVersion = draft.planVersion;
  }
  if (writable('remark') && draft.remark !== old?.remark) output.remark = draft.remark?.trim() ?? '';
  if ((!old || changed) && writable('lines')) {
    const prior = new Map(old?.lines?.map((row) => [row.id, row]));
    output.lines = draft.lines?.map((row) => {
      const previous = row.id ? prior.get(row.id) : undefined;
      const saved: LineInput = { id: row.id };
      if (kind === 'plan') {
        for (const key of ['seriesId', 'middleId', 'categoryId'] as const) {
          if (writable(key) && (row.confirmed?.includes(key) || row[key] !== previous?.[key])) saved[key] = row[key];
        }
        if (writable('quantity') && row.quantity !== previous?.quantity) saved.quantity = row.quantity;
        if (writable('theme') && row.theme !== previous?.theme) saved.theme = row.theme?.trim() ?? '';
        for (const key of ['genderId', 'waveId', 'listingMonth', 'targetCost', 'tagPrice'] as const) {
          if (!writable(key) || row[key] === previous?.[key]) continue;
          if (row[key] == null || row[key] === '') {
            if (previous?.[key] != null) (saved.clearKeys ??= []).push(key);
          } else Object.assign(saved, { [key]: row[key] });
        }
      } else {
        if (writable('quotaId') && row.quotaId !== previous?.quotaId) saved.quotaId = row.quotaId;
        if (writable('designerId') && (row.confirmed?.includes('designerId') || row.designerId !== previous?.designerId)) saved.designerId = row.designerId;
        for (const key of ['itemName', 'projectName'] as const) {
          if (writable(key) && row[key] !== previous?.[key]) saved[key] = row[key]?.trim() ?? '';
        }
      }
      if (writable('lineRemark') && row.lineRemark !== previous?.lineRemark) saved.lineRemark = row.lineRemark?.trim() ?? '';
      return saved;
    });
    const kept = new Set(draft.lines?.map((row) => row.id));
    output.removedIds = old?.lines?.map((row) => row.id).filter((id): id is Id => isId(id) && !kept.has(id));
  }
  return output;
}

export function generation(row: Plan): (Key & { lineIds: Id[] }) | undefined {
  const lineIds = row.lines?.map((r) => r.id).filter(isId) ?? [];
  if (!lineIds.length || lineIds.length > 50 || row.lines?.length !== lineIds.length ||
      row.status !== 'APPROVED' || new Set(lineIds).size !== lineIds.length || row.lines.some((r) => !!r.styleId)) return;
  return { id: row.id, version: row.version, lineIds };
}
