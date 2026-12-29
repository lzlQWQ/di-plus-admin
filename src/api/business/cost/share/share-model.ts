import type { Id } from '/@/types/id';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
import type { Values } from '/@/components/business/design/page-design';

export const headings = {
  number: '分摊单号',
  date: '归属日期',
  status: '状态',
  subject: '费用科目',
  expense: '待摊费用',
  adjustment: '调账金额',
  amount: '待摊总额',
  remark: '备注',
};
export const projectHeadings = {
  number: '制单号',
  project: '独立制造项目',
  quantity: '制造数量',
  cost: '分摊前成本',
  allocated: '分摊额',
  unitCost: '摊后单价',
  quote: '报价单价',
  variance: '单件成本减报价',
};
export const allocationHeadings = {
  monthAllocated: '本月分摊合计',
  cumulativeAllocated: '截至月末累计分摊',
  cumulativeUnitCost: '归集后单价',
};
export const states = { DRAFT: '待摊', APPROVED: '已审核', POSTED: '已结转', REVERSED: '已冲销', CANCELLED: '已作废' };
export const actions = {
  update: '保存',
  append: '追加项目',
  adjust: '调账',
  recalculate: '重算',
  approve: '审核',
  revoke: '撤审',
  post: '结转',
  reverse: '冲销',
  cancel: '作废',
};
export type Action = keyof typeof actions;
export type Query = HeaderQuery & { pageNum: number; pageSize: number; number?: string; status?: string; extensionFilter?: string };
export type Project = Partial<Record<keyof typeof projectHeadings | keyof typeof allocationHeadings, string>> & {
  id?: Id;
  mpsId?: Id;
  rowExtensions?: Values;
};
export type Sheet = Partial<Record<Exclude<keyof typeof headings, 'status'>, string>> & {
  id: Id;
  version: number;
  status?: keyof typeof states;
  projects?: Project[];
  history?: { occurTime: string; operation: string }[];
  byQuantity?: boolean;
  reason?: string;
  wageNumber?: string;
  wageId?: Id;
  wageAmount?: string;
  extensions?: Values;
};
export type Revision = Pick<Sheet, 'id' | 'version'>;
export type Change = Revision & Pick<Sheet, 'remark' | 'extensions' | 'projects' | 'byQuantity' | 'adjustment' | 'reason'>;

export function allowed(status?: string): Action[] {
  switch (status) {
    case 'DRAFT':
      return ['update', 'append', 'adjust', 'recalculate', 'approve', 'cancel'];
    case 'APPROVED':
      return ['revoke', 'post'];
    case 'POSTED':
      return ['reverse'];
    default:
      return [];
  }
}

// 只提交制造项目输入，引用制单时数量及成本由服务端读取。
export function newProject(row: Project, fromMps: boolean, quote: boolean): Project {
  const selected: Project = fromMps ? { mpsId: row.mpsId } : { project: row.project?.trim(), quantity: row.quantity, cost: row.cost };
  if (quote && row.quote != null) selected.quote = row.quote;
  return selected;
}

// 以原项目行键及制单双重核对。累计结果只供展示，不能覆盖本单分摊额或参与编辑。
export function withAllocations(projects: Project[], allocations: Project[]): Project[] {
  const byId = new Map(allocations.map((row) => [row.id, row]));
  return projects.map((row) => {
    const allocation = row.id && byId.get(row.id);
    if (!row.mpsId || !allocation || row.mpsId !== allocation.mpsId) return row;
    const { monthAllocated, cumulativeAllocated, cumulativeUnitCost } = allocation;
    return { ...row, monthAllocated, cumulativeAllocated, cumulativeUnitCost };
  });
}
