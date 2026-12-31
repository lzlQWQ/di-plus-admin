import Decimal from 'decimal.js';
import type { Order } from '/@/api/business/order/order-api';
import { canQueryItem } from '/@/api/business/product/item/item-stage';
import type { useUserStore } from '/@/store/modules/system/user';
import type { Id } from '/@/types/id';
import type { PlanLine, PlanOrder } from './material-plan-model';

type Access = Pick<ReturnType<typeof useUserStore>, 'permissionsReady' | 'hasPermission' | 'canViewField'>;
const Quantity = Decimal.clone({ precision: 80 });
const same = (a?: string, b?: string) => new Quantity(a ?? 0).eq(b ?? 0);

export function canPlanConsumption(user: Access) {
  const see = (resource: string, fields: string[]) => fields.every((key) => user.canViewField(resource, key));
  return user.permissionsReady && canQueryItem(user) &&
    ['order:productionorder:query', 'order:materialplan:query'].every((key) => user.hasPermission(key)) &&
    see('materialPlan', ['orderNo', 'lines', 'approved', 'partialApproved']) &&
    see('productionOrder', ['orderNo', 'status', 'adjustmentStatus', 'productionBom', 'lines']) &&
    see('productionOrderLine', ['itemId', 'po', 'quantity', 'color', 'colorCode', 'sizeName']) &&
    see('productItem', ['colors', 'sizes']) &&
    see('productionOrderBom', ['itemId', 'materialId', 'materialCode', 'accessoryFlag', 'quantity', 'lossRate', 'unitName', 'po', 'styleColor', 'styleSize']) &&
    see('materialPlanLine', ['itemId', 'itemCode', 'accessoryFlag', 'unitName', 'orderQty', 'singleQty', 'lossRate', 'plannedQty', 'approved',
      'confirmed', 'purchaseClosed', 'pendingQty', 'purchasedQty', 'offsetQty', 'issuedQty']);
}

function free(line: PlanLine) {
  return line.approved === false && line.confirmed === false && line.purchaseClosed === false &&
    [line.pendingQty, line.purchasedQty, line.offsetQty, line.issuedQty].every((value) => value != null && same(value, '0'));
}

export function canSelectConsumption(plan: PlanOrder, rows: PlanLine[]) {
  const ids = new Set(rows.map((line) => line.sourceBomId));
  return !!plan.id && plan.version != null && !!plan.orderNo && plan.approved === false && plan.partialApproved === false &&
    ids.size > 0 && ids.size <= 500 && rows.every((line) => line.sourceOrderId === plan.id && line.sourceOrderVersion === plan.version &&
      !!line.sourceBomId && !!line.sourceLineIds?.length && line.sourceLineIds.every(Boolean) && free(line));
}

export interface ConsumptionScope {
  pieces: string[];
  quantity: string;
  gross: string;
  unitName: string;
  date?: string;
  spec?: string;
  colorCode?: string;
}

/** 与服务端 OrderRules.plannedQuantity 同步，先逐配码舍入到八位，再合并同一条冻结用料。 */
export function grossDemand(pieces: string[], singleQty?: string, lossRate?: string) {
  if (!singleQty || !new Quantity(singleQty).gt(0) || (lossRate != null && (!lossRate || new Quantity(lossRate).isNegative()))) return;
  const unit = new Quantity(singleQty).times(new Quantity(lossRate ?? 0).div(100).plus(1));
  return pieces.reduce((sum, value) => sum.plus(unit.times(value).toDecimalPlaces(8, Decimal.ROUND_HALF_UP)), new Quantity(0)).toFixed();
}

/** 使用无筛选条件的最新单据校验真实配码和用量。选中部分配码时仍展示这一条用料的完整影响。 */
export function consumptionScopes(order: Order, plan: PlanOrder | undefined, selected: PlanLine[]) {
  if (!plan?.lines?.length || !order.id || order.version == null || plan.id !== order.id || plan.version !== order.version ||
    plan.approved !== false || plan.partialApproved !== false || order.status !== 'APPROVED' || order.productionReview?.released ||
    order.adjustmentStatus === 'PENDING' || !selected.length) return;
  const requested = new Map<Id, Set<Id>>();
  for (const row of selected) {
    if (row.sourceOrderId !== order.id || !row.sourceBomId || !row.sourceLineIds?.length) return;
    const keys = requested.get(row.sourceBomId) || new Set<Id>();
    for (const id of row.sourceLineIds) {
      if (!id || keys.has(id)) return;
      keys.add(id);
    }
    requested.set(row.sourceBomId, keys);
  }
  if (requested.size > 500) return;
  const rows = new Map<Id, PlanLine[]>();
  const seen = new Set<string>();
  for (const line of plan.lines) {
    if (!free(line) || line.sourceOrderId !== order.id || line.sourceOrderVersion !== order.version ||
      line.sourceLineIds?.length !== 1 || !line.sourceLineIds[0]) return;
    const key = line.sourceBomId + '/' + line.sourceLineIds[0];
    if (seen.has(key)) return;
    seen.add(key);
    if (!requested.has(line.sourceBomId)) continue;
    const group = rows.get(line.sourceBomId) || [];
    group.push(line);
    rows.set(line.sourceBomId, group);
  }
  const result = new Map<Id, ConsumptionScope>();
  for (const bom of order.productionBom || []) {
    if (!bom.id || !requested.has(bom.id)) continue;
    const group = rows.get(bom.id);
    if (!group?.length || result.has(bom.id) || !bom.materialId || typeof bom.accessoryFlag !== 'boolean' ||
      typeof bom.quantity !== 'string' || (bom.lossRate != null && typeof bom.lossRate !== 'string') ||
      order.productionReview?.[bom.accessoryFlag ? 'accessory' : 'fabric']) return;
    for (const id of requested.get(bom.id)!) if (!seen.has(bom.id + '/' + id)) return;
    const first = group[0];
    if (!first.unitName || first.unitName !== bom.unitName) return;
    const pieces: string[] = [];
    let gross = new Quantity(0);
    for (const line of group) {
      if (!line.orderQty || !new Quantity(line.orderQty).gt(0) || !line.plannedQty || line.itemId !== bom.materialId ||
        line.accessoryFlag !== bom.accessoryFlag || line.unitName !== first.unitName || line.spec !== first.spec ||
        line.colorCode !== first.colorCode || !line.singleQty || !same(line.singleQty, bom.quantity) ||
        !same(line.lossRate, bom.lossRate ?? undefined)) return;
      pieces.push(line.orderQty);
      gross = gross.plus(line.plannedQty);
    }
    if (grossDemand(pieces, bom.quantity, bom.lossRate ?? undefined) !== gross.toFixed()) return;
    result.set(bom.id, {
      pieces, quantity: pieces.reduce((sum, n) => sum.plus(n), new Quantity(0)).toFixed(),
      gross: gross.toFixed(), unitName: first.unitName, date: order.orderDate, spec: first.spec, colorCode: first.colorCode,
    });
  }
  return result.size === requested.size ? result : undefined;
}
