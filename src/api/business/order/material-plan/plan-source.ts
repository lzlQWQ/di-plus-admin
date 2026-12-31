import { planReview, type PlanLine, type PlanOrder } from './material-plan-model';

/** 物料计划和采购选用共用原始来源字段授权，不能从另一入口恢复被裁剪的列。 */
type PlanUser = {
  canViewField(resource: string, field: string): boolean;
  hasPermission(permission: string): boolean;
};

export function canReadPlanLines(user: PlanUser) {
  return (
    user.canViewField('materialPlan', 'lines') &&
    user.canViewField('productionOrder', 'lines') &&
    user.canViewField('productionOrder', 'productionBom') &&
    user.canViewField('materialPlanLine', 'itemId') &&
    user.canViewField('productionOrderLine', 'itemId') &&
    ['itemId', 'materialId', 'po', 'styleColor', 'styleSize'].every((key) => user.canViewField('productionOrderBom', key)) &&
    user.hasPermission('product:item:query') &&
    ['code', 'name'].every((key) => user.canViewField('productItem', key))
  );
}

const sources: Record<string, [string, string]> = {
  approved: ['materialPlan', 'approved'],
  mateSource: ['productionOrderBom', 'mateSource'],
  spareFlag: ['productionOrderBom', 'spareFlag'],
  sourceOrderNo: ['productionOrder', 'orderNo'],
  itemId: ['productionOrderBom', 'materialId'],
  itemCode: ['productionOrderBom', 'materialCode'],
  itemName: ['productionOrderBom', 'materialName'],
  accessoryFlag: ['productionOrderBom', 'accessoryFlag'],
  spec: ['productionOrderBom', 'specName'],
  colorCode: ['productionOrderBom', 'colorNumber'],
  color: ['productionOrderBom', 'colorNumber'],
  unitName: ['productionOrderBom', 'unitName'],
  usageName: ['productionOrderBom', 'usageName'],
  singleQty: ['productionOrderBom', 'quantity'],
  lossRate: ['productionOrderBom', 'lossRate'],
  styleCode: ['productionOrderLine', 'itemCode'],
  po: ['productionOrderLine', 'po'],
  orderQty: ['productionOrderLine', 'quantity'],
  orderSize: ['productionOrderLine', 'sizeName'],
  orderColor: ['productionOrderLine', 'color'],
  orderColorCode: ['productionOrderLine', 'colorCode'],
};

export function canViewPlanLine(user: PlanUser, key: string) {
  return user.canViewField('materialPlanLine', key) && (!sources[key] || user.canViewField(...sources[key]));
}

/** 试算和带入只接受同一订单版本下已经满足公司审批条件的实际配码。 */
export function readableDemand(order: PlanOrder, user: PlanUser) {
  if (!Array.isArray(order.lines) || !order.orderNo || !order.id || !Number.isSafeInteger(order.version) || order.version! < 0)
    throw new Error('未取得完整计划或订单版本，请刷新');
  const review = planReview(order, user, true);
  if (review.transferWarning) throw new Error(review.transferWarning);
  const keys = new Set<string>();
  const rows: PlanLine[] = [];
  for (const row of order.lines) {
    if (row.purchaseClosed === true || row.sourceOrderId !== order.id || row.sourceOrderVersion !== order.version ||
      !Array.isArray(row.sourceLineIds) || row.sourceLineIds.length !== 1 || !row.sourceBomId || !row.sourceLineIds[0]) continue;
    if (review.required && review.approved !== true && (!canViewPlanLine(user, 'approved') || row.approved !== true)) continue;
    const key = row.sourceBomId + '/' + row.sourceLineIds[0];
    if (keys.has(key)) throw new Error('计划来源重复，请刷新后核对');
    keys.add(key);
    rows.push(row);
  }
  return rows;
}
