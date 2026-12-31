import type { Id } from '/@/types/id';
import type { Item } from '/@/api/business/product/item/item-model';
import type { Values } from '/@/components/business/design/page-design';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';

export interface Line {
  id?: Id;
  salesLineId?: Id;
  skuId?: Id;
  skuLabel?: string;
  quantity?: string;
  lineRemark?: string;
  productionId?: Id;
  productionNo?: string;
  productionFactoryId?: Id;
  productionFactoryName?: string;
  itemId?: Id;
  itemCode?: string;
  targetVersion?: number;
  reversible?: boolean;
  productionLineId?: Id;
  productionVersion?: number;
  rowExtensions?: Values;
}

/** 每款一份，只投影可见技术组。 */
export type Technical = Pick<Item, 'measurements' | 'crafts' | 'operations' | 'attachmentFiles'> & { itemCode: string; version: number };

export interface CustomOrder {
  id: Id;
  version: number;
  number?: string;
  kind?: Kind;
  status?: string;
  customerId?: Id;
  customerName?: string;
  dueDate?: string;
  salesId?: Id;
  salesNumber?: string;
  salesVersion?: number;
  productionGroups?: boolean;
  remark?: string;
  lines?: Line[];
  technicalData?: Technical[];
  extensions?: Values;
}

export interface Query extends HeaderQuery {
  pageNum: number;
  pageSize: number;
  kind?: string;
  status?: string;
  number?: string;
  extensionFilter?: string;
}

export const actions = {
  technical: {
    title: '带入款号技术资料',
    from: 'DRAFT',
  },
  submit: {
    title: '提交',
    from: 'DRAFT',
  },
  withdraw: {
    title: '撤回',
    from: 'SUBMITTED',
  },
  approve: {
    title: '审核',
    from: 'SUBMITTED',
  },
  unapprove: {
    title: '撤审',
    from: 'APPROVED',
  },
  finance: {
    title: '财审',
    from: 'APPROVED',
  },
  unfinance: {
    title: '撤销财审',
    from: 'FINANCED',
  },
  produce: {
    title: '确认转生产',
    from: 'FINANCED',
  },
  reverse: {
    title: '撤销转生产',
    from: 'PRODUCED',
  },
  cancel: {
    title: '作废',
    from: 'DRAFT',
  },
} as const;
export const kinds = { CUSTOM: '定制单', PRODUCTION: '生产定制单', NOTICE: '生产通知' };
export type Kind = keyof typeof kinds;
export type Action = keyof typeof actions;
export const states: Record<string, string> = {
  DRAFT: '草稿',
  SUBMITTED: '已提交',
  APPROVED: '已审核',
  FINANCED: '已财审',
  PART_PRODUCED: '部分转产',
  PRODUCED: '已转产',
  VOID: '已作废',
};
export const titles: Record<string, string> = {
  kind: '类型',
  customerId: '客户',
  salesId: '来源销售订单',
  dueDate: '交货日期',
  remark: '定制要求',
  lines: '明细',
  salesLineId: '来源销售明细',
  skuId: '款色码规格',
  quantity: '件数',
  lineRemark: '明细说明',
  number: '单号',
  status: '状态',
  productionId: '生成生产单',
  createTime: '创建时间',
  updateTime: '更新时间',
  technicalData: '款号技术资料',
};
export const resource = 'orderCustom';

export function allowedActions(doc: Partial<CustomOrder>, can: (op: string) => boolean) {
  return (Object.keys(actions) as Action[]).filter(
    (op) =>
      can(op) &&
      (doc.status === actions[op].from || (doc.status === 'PART_PRODUCED' && (op === 'produce' || op === 'reverse'))) &&
      (op !== 'technical' || (!!doc.id && can('update'))) &&
      (!['produce', 'reverse'].includes(op) || doc.kind === 'NOTICE')
  );
}

export function headerBody(doc: Partial<CustomOrder>, write: (key: string) => boolean) {
  const result: Record<string, unknown> = doc.id ? { id: doc.id, version: doc.version } : { kind: doc.kind };
  if (write('remark')) result.remark = doc.remark ?? '';
  if (doc.kind === 'NOTICE') {
    if (!doc.id) result.salesId = doc.salesId;
    if (write('lines')) result.salesVersion = doc.salesVersion;
  } else {
    if (write('customerId')) result.customerId = doc.customerId;
    if (write('dueDate')) result.dueDate = doc.dueDate;
  }
  return result;
}

export interface ProductionGroup {
  salesVersion: number;
  rows: { id: Id }[];
  factoryId?: Id;
  periodId?: Id;
  targetVersion?: number;
}

// 选择用通知行主键，顺序按来源原行。撤回限定一个完整生产单，不接受被表头筛掉的行。
export function productionGroup(doc: CustomOrder, op: 'produce' | 'reverse', keys: Id[], visible: Set<Id>): ProductionGroup | undefined {
  if (doc.kind !== 'NOTICE' || !doc.productionGroups || doc.salesVersion == null || !Number.isSafeInteger(doc.salesVersion) ||
      doc.salesVersion < 0 || !allowedActions(doc, () => true).includes(op) || !keys.length || keys.length > 500) return;
  const chosen = new Set(keys);
  if (chosen.size !== keys.length || keys.some(id => !id || !visible.has(id))) return;
  const lines = doc.lines?.filter(row => row.id && chosen.has(row.id)) ?? [];
  if (lines.length !== keys.length || new Set(lines.map(row => row.id)).size !== keys.length) return;
  const group: ProductionGroup = { salesVersion: doc.salesVersion, rows: lines.map(row => ({ id: row.id! })) };
  if (op === 'produce') return lines.every(row => !row.productionId && row.itemId && row.salesLineId) ? group : undefined;
  const { productionId, targetVersion } = lines[0];
  if (!productionId || targetVersion == null || !Number.isSafeInteger(targetVersion) || targetVersion < 0 ||
      lines.some(row => !row.reversible || row.productionId !== productionId || row.targetVersion !== targetVersion) ||
      doc.lines?.filter(row => row.productionId === productionId).length !== keys.length) return;
  return { ...group, targetVersion };
}

/** 一次只带入同一生产单的真实行键，缺行、重号或版本不一致时不提交部分明细。 */
export function cooperationSource(doc: CustomOrder, selected: Line) {
  const { productionId: id, productionVersion: version } = selected;
  if (!id || version == null || !['PRODUCED', 'PART_PRODUCED'].includes(doc.status ?? '') || doc.kind !== 'NOTICE') return;
  const rows = doc.lines?.filter((line) => line.productionId === id) ?? [];
  const ids = rows.flatMap((line) => (line.productionLineId && line.productionVersion === version ? [line.productionLineId] : []));
  if (!ids.length || new Set(ids).size !== rows.length || !ids.includes(selected.productionLineId ?? '')) return;
  return { id, version, ids };
}

export function lineBody(line: Line, notice: boolean, write: (key: string) => boolean) {
  const result: Record<string, unknown> = line.id ? { id: line.id } : {};
  if (notice) {
    if (!line.id && write('salesLineId')) result.salesLineId = line.salesLineId;
  } else {
    if (write('skuId')) result.skuId = line.skuId;
    if (write('quantity')) result.quantity = line.quantity;
  }
  if (write('lineRemark')) result.lineRemark = line.lineRemark ?? '';
  return result;
}
