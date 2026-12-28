import type { ProcessingLine } from '/@/api/business/cooperation/processing-api';
import type { PlanLine } from '/@/api/business/order/material-plan/material-plan-model';
import type { Kind, Line } from '/@/api/business/order/order-api';
import { displayDecimal } from '/@/lib/decimal';
import { validQuantity } from '/@/components/business/cooperation/components/detail-lines';

type Rights = {
  hasPermission(permission: string): boolean;
  canViewField(resource: string, field: string): boolean;
  canEditField(resource: string, field: string): boolean;
};

type Writable = (key: string) => boolean;
export type Purchase = 'fabricPurchase' | 'accessoryPurchase';

function archiveAccess(user: Rights, accessory: boolean) {
  return (
    user.hasPermission(accessory ? 'material:accessory:query' : 'material:item:query') &&
    ['code', 'name', 'purchaseUnitId'].every((key) => user.canViewField(accessory ? 'materialAccessory' : 'materialItem', key))
  );
}

export function canUsePlan(user: Rights, write: Writable) {
  const fields = (resource: string, ...keys: string[]) => keys.every((key) => user.canViewField(resource, key));
  return (
    ['order:materialplan:query', 'order:productionorder:query', 'product:item:query'].every((key) => user.hasPermission(key)) &&
    fields('materialPlan', 'orderNo', 'lines') &&
    fields('productionOrder', 'orderNo', 'status', 'lines', 'productionBom') &&
    fields('productItem', 'code', 'name') &&
    fields('productionOrderLine', 'itemId', 'quantity') &&
    fields('productionOrderBom', 'itemId', 'materialId', 'po', 'styleColor', 'styleSize', 'quantity', 'lossRate', 'accessoryFlag') &&
    fields('materialPlanLine', 'itemId', 'plannedQty', 'accessoryFlag') &&
    (['itemCode', 'itemName'] as const).some((key) => planView(user, key)) &&
    (archiveAccess(user, false) || archiveAccess(user, true)) &&
    ['lines', 'lineType', 'materialId', 'quantity'].every(write)
  );
}

const sourceFields = {
  itemCode: ['productionOrderBom', 'materialCode'],
  itemName: ['productionOrderBom', 'materialName'],
  spec: ['productionOrderBom', 'specName'],
  unitName: ['productionOrderBom', 'unitName'],
  po: ['productionOrderLine', 'po'],
  orderColor: ['productionOrderLine', 'color'],
  orderSize: ['productionOrderLine', 'sizeName'],
} as const;

export function planView(user: Rights, key: keyof typeof sourceFields) {
  const [resource, field] = sourceFields[key];
  return user.canViewField('materialPlanLine', key) && user.canViewField(resource, field);
}

export function planVisible(user: Rights, row: PlanLine) {
  return (
    !!row.sourceOrderId &&
    !!row.sourceBomId &&
    !!row.sourceLineIds?.length &&
    !!row.itemId &&
    typeof row.accessoryFlag === 'boolean' &&
    archiveAccess(user, row.accessoryFlag) &&
    ((planView(user, 'itemCode') && !!row.itemCode) || (planView(user, 'itemName') && !!row.itemName)) &&
    validQuantity(row.plannedQty)
  );
}

// 计划毛需求按工艺单位计算。单位未确认时不将原值直接当成采购单位数量。
export function copyPlan(user: Rights, row: PlanLine, write: Writable, purchaseUnit?: string) {
  if (!canUsePlan(user, write) || !planVisible(user, row)) throw new Error('用料计划或加工明细权限已变化，请重新选择');
  const sameUnit = purchaseUnit && planView(user, 'unitName') && row.unitName?.trim() === purchaseUnit.trim();
  return {
    lineType: 'BOM',
    materialId: row.itemId,
    materialName: [planView(user, 'itemCode') && row.itemCode, planView(user, 'itemName') && row.itemName].filter(Boolean).join(' · '),
    ...(sameUnit ? { quantity: displayDecimal(row.plannedQty) } : {}),
    ...(write('spec') && planView(user, 'spec') && row.spec ? { spec: row.spec } : {}),
  };
}

export function canPurchase(user: Rights, kind: Kind, editing = false) {
  if (kind !== 'fabricPurchase' && kind !== 'accessoryPurchase') return false;
  const prefix = kind === 'fabricPurchase' ? 'order:fabricpurchase' : 'order:accessorypurchase';
  const allowed = (group: string, field: string) => user.canViewField(group, field) && (editing || user.canEditField(group + 'Create', field));
  return (
    [
      'cooperation:material:query',
      'cooperation:material:progress',
      'cooperation:material:purchase',
      prefix + ':query',
      prefix + (editing ? ':update' : ':add'),
    ].every((key) => user.hasPermission(key)) &&
    (editing || (user.hasPermission('partner:supplier:query') && user.canViewField('partnerSupplier', 'name'))) &&
    archiveAccess(user, kind === 'accessoryPurchase') &&
    [
      'status',
      'number',
      'lines',
      'lineType',
      'materialId',
      'spec',
      'quantity',
      'reservedQty',
      'issuedQty',
      'returnedQty',
      'purchasedQty',
      'availablePurchaseQty',
    ].every((key) => user.canViewField('cooperationMaterial', key)) &&
    user.canViewField(kind, 'status') &&
    (editing ? user.canViewField(kind, 'lines') : ['partyId', 'orderDate', 'deliveryDate', 'lines'].every((key) => allowed(kind, key))) &&
    ['itemId', 'quantity', 'processingLineId', 'unitName', 'spec'].every((key) => allowed(kind + 'Line', key)) &&
    (editing || ['itemCode', 'itemName'].some((key) => user.canViewField(kind + 'Line', key)))
  );
}

export function processingTarget(row: ProcessingLine): Purchase | undefined {
  if (row.lineType !== 'BOM' || !row.id || !row.materialId || typeof row.accessoryFlag !== 'boolean' || !validQuantity(row.availablePurchaseQty))
    return;
  return row.accessoryFlag ? 'accessoryPurchase' : 'fabricPurchase';
}

export function purchaseLine(
  user: Rights,
  kind: Purchase,
  row: ProcessingLine,
  number: string,
  archive: { code?: string; name?: string; unitName?: string }
): Line {
  if (!canPurchase(user, kind) || !number || processingTarget(row) !== kind) throw new Error('请选择同类且有可采购量的加工用料');
  const resource = kind + 'Line';
  if (!archive.unitName) throw new Error('请先核对物料档案的采购单位和单位权限');
  return {
    processingLineId: row.id,
    processingNo: number,
    itemId: row.materialId,
    ...(user.canViewField(resource, 'itemCode') ? { itemCode: archive.code } : {}),
    ...(user.canViewField(resource, 'itemName') ? { itemName: archive.name } : {}),
    ...(row.spec ? { spec: row.spec } : {}),
    quantity: displayDecimal(row.availablePurchaseQty),
    unitName: archive.unitName,
  };
}

export function validProcessingPurchase(user: Rights, kind: Kind, rows: Line[], limits: Map<string, string>) {
  const keys = new Set(rows.map((row) => row.processingLineId));
  return (
    canPurchase(user, kind) &&
    rows.length > 0 &&
    keys.size === rows.length &&
    rows.every(
      (row) =>
        row.processingLineId &&
        limits.has(row.processingLineId) &&
        validQuantity(row.quantity, limits.get(row.processingLineId)) &&
        !row.requisitionLineId &&
        !row.sourceOrderId &&
        row.sourceOrderVersion == null &&
        !row.sourceLineIds?.length &&
        !row.sourceBomId &&
        !row.productionNo
    )
  );
}
