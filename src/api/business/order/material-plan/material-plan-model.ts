import Decimal from 'decimal.js';
import type { Line } from '/@/api/business/order/order-api';
import type { Id } from '/@/types/id';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';

export interface PlanQuery extends HeaderQuery {
  pageNum: number;
  pageSize: number;
  orderId?: Id;
  headersOnly?: boolean;
  /** 加工用料选择按全部可见需求查排，再按明细或同单同一 BOM 分页。 */
  processingMode?: 'LINES' | 'BOM';
  keyword?: string;
  po?: string;
  accessoryFlag?: boolean;
}

export interface PlanOrder {
  id: Id;
  orderNo?: string;
  version?: number;
  deliveryDate?: string;
  approvalRequired?: boolean;
  approved?: boolean;
  partialApproved?: boolean;
  confirmationRequired?: boolean;
  lines?: PlanLine[];
}

export type PlanAction = 'approve' | 'unapprove' | 'confirm' | 'unconfirm' | 'reserve';
export interface PlanSelection {
  sourceBomId: Id;
  sourceLineId: Id;
}

export function planReview(
  order: PlanOrder | undefined,
  user: { canViewField(resource: string, field: string): boolean; hasPermission(key: string): boolean },
  canSeeLines: boolean
) {
  const canSeeRequirement = user.canViewField('materialPlan', 'approvalRequired');
  const required = canSeeRequirement ? order?.approvalRequired : undefined;
  const approved = user.canViewField('materialPlan', 'approved') ? order?.approved : undefined;
  let action: PlanAction | undefined;
  if (order?.id && order.version != null && typeof required === 'boolean') {
    if (approved === true && user.hasPermission('order:materialplan:unapprove')) action = 'unapprove';
    if (
      required &&
      approved === false &&
      user.hasPermission('order:materialplan:approve') &&
      canSeeLines &&
      user.canViewField('materialPlanLine', 'plannedQty') &&
      ['colors', 'sizes'].every((key) => user.canViewField('productItem', key)) &&
      ['quantity', 'lossRate'].every((key) => user.canViewField('productionOrderBom', key)) &&
      ['po', 'quantity', 'color', 'colorCode', 'sizeName'].every((key) => user.canViewField('productionOrderLine', key))
    )
      action = 'approve';
  }
  let transferWarning = '';
  // 免审公司不要求新增字段授权。无法查看公司要求时保留原手工入口，转单仍由后端重验。
  if (canSeeRequirement && typeof required !== 'boolean') {
    transferWarning = '计划审核要求未加载，请刷新核对。';
  } else if (required === true && approved !== true && !(approved === false && order?.partialApproved && user.canViewField('materialPlan', 'partialApproved'))) {
    transferWarning = approved === false ? '请先审核相应需求行，再生成申购单或直接采购。' : '请检查物料计划审核状态查看权限。';
  }
  const partial = user.canViewField('materialPlan', 'partialApproved') && approved === false && order?.partialApproved === true;
  const confirm = user.canViewField('materialPlan', 'confirmationRequired') ? order?.confirmationRequired : undefined;
  const rowActions: PlanAction[] = [];
  if (order?.version != null && canSeeLines && typeof required === 'boolean' && typeof approved === 'boolean'
    && user.canViewField('materialPlan', 'partialApproved') && user.canViewField('materialPlanLine', 'approved')
    && user.canViewField('materialPlanLine', 'plannedQty')
    && ['colors', 'sizes'].every((key) => user.canViewField('productItem', key))
    && ['quantity', 'lossRate'].every((key) => user.canViewField('productionOrderBom', key))
    && ['po', 'quantity', 'color', 'colorCode', 'sizeName'].every((key) => user.canViewField('productionOrderLine', key))) {
    if (required && !approved && user.hasPermission('order:materialplan:approve')) rowActions.push('approve');
    if ((approved || partial) && user.hasPermission('order:materialplan:unapprove')) rowActions.push('unapprove');
    const canMatch = (['Hold', 'Transit'] as const).some((source) =>
      user.hasPermission('order:materialplan:auto' + source) &&
      ['query', 'add', 'transfer'].every((op) => user.hasPermission('supply:' + source.toLowerCase() + ':' + op)));
    if ((!required || approved || partial) && canMatch && user.hasPermission('order:materialplan:transfer') &&
        user.hasPermission('order:productionorder:transfer') && user.canViewField('productionOrder', 'orderDate') &&
        ['itemId', 'itemName', 'sourceOrderNo', 'accessoryFlag', 'spec', 'color', 'colorCode', 'unitName', 'pendingQty',
          'purchasedQty', 'remainingQty', 'offsetQty', 'purchaseClosed'].every((key) => user.canViewField('materialPlanLine', key))) {
      rowActions.push('reserve');
    }
    if (typeof confirm === 'boolean' && user.canViewField('materialPlanLine', 'confirmed')) {
      if (required && confirm && user.hasPermission('order:materialplan:confirm')) rowActions.push('confirm');
      if ((confirm || order.lines?.some((line) => line.confirmed)) && user.hasPermission('order:materialplan:unconfirm')) rowActions.push('unconfirm');
    }
  }
  return { required, approved, action, transferWarning, partial, confirm, rowActions };
}

/** 只允许提交完整、同版本且符合目标状态的配码行，不传汇总行。 */
export function selectedForReview(order: PlanOrder, action: PlanAction, lines: PlanLine[]): PlanSelection[] | undefined {
  if (!lines.length || lines.length > 500 || !lines.every((line) => {
    if (line.sourceOrderId !== order.id || line.sourceOrderVersion !== order.version || !line.sourceBomId ||
      line.sourceLineIds?.length !== 1 || !line.sourceLineIds[0]) return false;
    if (action === 'unapprove') return line.approved === true;
    if (action === 'reserve') return (order.approvalRequired === false || order.approved === true || line.approved === true) && hasDemand(line);
    if (line.approved !== false) return false;
    if (action === 'approve') return !order.confirmationRequired || line.confirmed === true;
    return line.confirmed === (action === 'unconfirm');
  })) return;
  return lines.map((line) => ({ sourceBomId: line.sourceBomId, sourceLineId: line.sourceLineIds[0] }));
}

export interface PlanLine {
  sourceOrderId: Id;
  sourceOrderVersion: number;
  sourceBomId: Id;
  sourceLineIds: Id[];
  sourceOrderNo?: string;
  styleCode?: string;
  po?: string;
  orderColor?: string;
  orderColorCode?: string;
  orderSize?: string;
  orderQty?: string;
  itemId?: Id;
  itemCode?: string;
  itemName?: string;
  accessoryFlag?: boolean;
  spec?: string;
  colorCode?: string;
  color?: string;
  unitName?: string;
  singleQty?: string;
  lossRate?: string;
  usageName?: string;
  plannedQty?: string;
  pendingQty?: string;
  purchasedQty?: string;
  deliveryGiftQty?: string;
  offsetQty?: string;
  issuedQty?: string;
  remainingQty?: string;
  purchaseClosed?: boolean;
  approved?: boolean;
  confirmed?: boolean;
  mateSource?: string;
  spareFlag?: boolean;
}

const Quantity = Decimal.clone({ precision: 60 });
export const hasDemand = (line: PlanLine) => line.purchaseClosed !== true && line.remainingQty != null && new Quantity(line.remainingQty).gt(0);

// 汇总只在同一条订单 BOM 内合并，保留实际生产行标识，不通过 PO 文本推断来源。
export function groupDemand(lines: PlanLine[]) {
  const groups = new Map<string, PlanLine[]>();
  for (const line of lines) {
    const key = line.sourceOrderId + '/' + line.sourceBomId;
    const parts = groups.get(key) || [];
    parts.push(line);
    groups.set(key, parts);
  }
  return Array.from(groups.values(), (parts) => {
    const row: PlanLine = { ...parts[0], sourceLineIds: parts.flatMap((p) => p.sourceLineIds) };
    if (parts.some((part) => part.purchaseClosed !== row.purchaseClosed)) row.purchaseClosed = undefined;
    if (parts.some((part) => part.approved !== row.approved)) row.approved = undefined;
    if (parts.some((part) => part.confirmed !== row.confirmed)) row.confirmed = undefined;
    for (const key of ['po', 'orderColor', 'orderColorCode', 'orderSize'] as const) {
      row[key] = [...new Set(parts.map((part) => part[key]).filter(Boolean))].join(',') || undefined;
    }
    for (const key of ['orderQty', 'plannedQty', 'pendingQty', 'purchasedQty', 'deliveryGiftQty', 'offsetQty', 'issuedQty', 'remainingQty'] as const) {
      row[key] = parts.some((p) => p[key] == null) ? undefined : parts.reduce((acc, p) => acc.plus(p[key]!), new Quantity(0)).toFixed();
    }
    return row;
  });
}

/** 分批转单只改变当前草稿的采购或申购量。保留原需求和全部来源键供服务端重新分摊。 */
export function transferQuantity(row: PlanLine, amount?: string | null) {
  if (amount == null || amount === '') return row.remainingQty;
  if (!/^\d{1,12}(\.\d{1,8})?$/.test(amount) || !new Quantity(amount).gt(0) || !hasDemand(row) ||
    new Quantity(amount).gt(row.remainingQty!)) return;
  return amount;
}

export function transferLine(row: PlanLine, canView: (key: string) => boolean, canWrite: (key: string) => boolean, amount?: string | null): Line {
  if (
    !hasDemand(row) ||
    !row.itemId ||
    !row.sourceOrderId ||
    !row.sourceBomId ||
    row.sourceOrderVersion == null ||
    !row.sourceLineIds?.length ||
    !row.sourceOrderNo
  )
    throw new Error('需求已覆盖或来源不完整，请刷新后重新选择');
  if (!['itemId', 'quantity', 'productionNo', 'po', 'unitName'].every((k) => canView(k) && canWrite(k)))
    throw new Error('缺少物料、数量、单位、生产单号或 PO 的明细新增权限');
  const quantity = transferQuantity(row, amount);
  if (!quantity) throw new Error('本次数量须大于零且不超过未覆盖量，最多 12 位整数和 8 位小数');
  const line: Line = {
    sourceOrderId: row.sourceOrderId,
    sourceBomId: row.sourceBomId,
    sourceOrderVersion: row.sourceOrderVersion,
    sourceLineIds: [...row.sourceLineIds],
    productionNo: row.sourceOrderNo,
    itemId: row.itemId,
    quantity,
  };
  if (canView('itemCode')) line.itemCode = row.itemCode;
  if (canView('itemName')) line.itemName = row.itemName;
  const data = { ...row, part: row.usageName, usageUnit: row.unitName };
  for (const key of [
    'styleCode',
    'po',
    'orderColor',
    'orderColorCode',
    'orderSize',
    'orderQty',
    'spec',
    'colorCode',
    'color',
    'unitName',
    'singleQty',
    'lossRate',
    'part',
    'usageUnit',
  ] as const) {
    if (canView(key) && canWrite(key) && data[key] != null && data[key] !== '') line[key] = data[key];
  }
  if (
    (line.po?.length || 0) > 500 ||
    (line.orderColor?.length || 0) > 180 ||
    (line.orderColorCode?.length || 0) > 100 ||
    (line.orderSize?.length || 0) > 100
  )
    throw new Error('合并后来源过多，请切换到明细分批选择');
  return line;
}
