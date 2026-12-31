import { displayDecimal } from '/@/lib/decimal';
import { kinds, type Kind, type Line } from '/@/api/business/order/order-api';
import { canQueryItem } from '/@/api/business/product/item/item-stage';
import { transferLine, transferQuantity, type PlanLine, type PlanOrder } from '/@/api/business/order/material-plan/material-plan-model';
import { canReadPlanLines, canViewPlanLine, readableDemand } from '/@/api/business/order/material-plan/plan-source';
import type { useUserStore } from '/@/store/modules/system/user';

type User = Pick<ReturnType<typeof useUserStore>, 'permissionsReady' | 'hasPermission' | 'canViewField' | 'canEditField'>;
const required = ['itemId', 'quantity', 'productionNo', 'po', 'unitName'];
const planKeys = ['sourceOrderNo', 'itemId', 'accessoryFlag', 'plannedQty', 'remainingQty', 'unitName', 'po'];
const optional = ['itemCode', 'itemName', 'spec', 'colorCode', 'color', 'styleCode', 'usageName', 'orderColor', 'orderColorCode',
  'orderSize', 'orderQty', 'singleQty', 'lossRate'] as const;
const id = (value: unknown): value is string => typeof value === 'string' && /^[1-9]\d{0,18}$/.test(value);
export type Demand = PlanLine & { key: string };

/** 新开采购校验新增权限，在已有采购单中追加则校验单头修改与明细新增。 */
export function canPickDemand(user: User, kind: Kind, editing: boolean) {
  if (!user.permissionsReady || (kind !== 'fabricPurchase' && kind !== 'accessoryPurchase')) return false;
  const accessory = kind === 'accessoryPurchase';
  const visible = (key: string) => user.canViewField(kind + 'Line', key);
  return [kinds[kind].perm + ':query', kinds[kind].perm + (editing ? ':update' : ':add'),
    'order:materialplan:query', 'order:materialplan:transfer', 'order:productionorder:query',
    accessory ? 'material:accessory:query' : 'material:item:query'].every(key => user.hasPermission(key))
    && canReadPlanLines(user) && canQueryItem(user) && user.canViewField('materialPlan', 'orderNo')
    && user.canViewField(kind, 'lines') && user.canEditField(kind + (editing ? '' : 'Create'), 'lines')
    && ['orderNo', 'status'].every(key => user.canViewField('productionOrder', key))
    && ['quantity', 'po'].every(key => user.canViewField('productionOrderLine', key))
    && ['quantity', 'lossRate'].every(key => user.canViewField('productionOrderBom', key))
    && ['name', 'code'].every(key => user.canViewField(accessory ? 'materialAccessory' : 'materialItem', key))
    && planKeys.every(key => canViewPlanLine(user, key))
    && required.every(key => visible(key) && user.canEditField(kind + 'LineCreate', key))
    && ['itemCode', 'itemName'].some(key => visible(key) && canViewPlanLine(user, key));
}

export function sameDemand(left: Line, right: Line) {
  return !!left.sourceOrderId && !!left.sourceBomId && left.sourceOrderId === right.sourceOrderId &&
    left.sourceBomId === right.sourceBomId && left.itemId === right.itemId &&
    !!left.sourceLineIds?.some(key => right.sourceLineIds?.includes(key));
}

/** 与生产订单真实 BOM 配码逐行对应。计划以普通明细查询，不接收加工汇总键。 */
export function availableDemand(order: PlanOrder, kind: Kind, user: User, existing: Line[]): Demand[] {
  const rows: Demand[] = [];
  for (const row of readableDemand(order, user)) {
    if (!id(order.id) || row.accessoryFlag !== (kind === 'accessoryPurchase')) continue;
    if (row.sourceOrderId !== order.id || row.sourceOrderVersion !== order.version || row.sourceOrderNo !== order.orderNo ||
      !id(row.sourceBomId) || !id(row.itemId) || !Array.isArray(row.sourceLineIds) || row.sourceLineIds.length !== 1 ||
      !id(row.sourceLineIds[0]) || !row.unitName || !row.plannedQty || !row.remainingQty) continue;
    if (!/^\d{1,14}(?:\.\d{1,10})?$/.test(row.remainingQty) || !/[1-9]/.test(row.remainingQty)) continue;
    const key = [order.id, row.sourceBomId, row.sourceLineIds[0]].join('/');
    const safe: Demand = { key, sourceOrderId: order.id, sourceBomId: row.sourceBomId, sourceOrderVersion: row.sourceOrderVersion,
      sourceLineIds: [...row.sourceLineIds], sourceOrderNo: order.orderNo, itemId: row.itemId, accessoryFlag: row.accessoryFlag,
      unitName: row.unitName, plannedQty: row.plannedQty, remainingQty: row.remainingQty, po: row.po };
    for (const name of optional) {
      if (canViewPlanLine(user, name) && row[name] != null && (!['itemCode', 'itemName'].includes(name) || user.canViewField(kind + 'Line', name))) {
        safe[name] = row[name];
      }
    }
    if ((safe.itemCode || safe.itemName) && !existing.some(line => sameDemand(line, safe))) rows.push(safe);
  }
  return rows;
}

/** 重取原单之后按原始主键、版本、显示和带入字段逐行核对，任意一行变化均不追加。 */
export function checkedDemand(selected: Demand[], fresh: Demand[], kind: Kind, user: User, editing: boolean, amount?: string | null) {
  if (!selected.length || selected.length > 500 || !canPickDemand(user, kind, editing)) throw new Error('请检查采购权限和所选行数');
  if (new Set(selected.map(row => row.key)).size !== selected.length) throw new Error('所选需求重复，请重新选择');
  const current = new Map(fresh.map(row => [row.key, row]));
  return selected.map(row => {
    const now = current.get(row.key);
    if (!now || now.accessoryFlag !== (kind === 'accessoryPurchase') || JSON.stringify(now) !== JSON.stringify(row))
      throw new Error('计划、未覆盖量或权限已变化，请刷新后重新选择');
    const qty = selected.length === 1 && amount ? amount : displayDecimal(now.remainingQty);
    if (!transferQuantity(now, qty)) throw new Error('请按未覆盖量核对采购数量，最多 12 位整数和 8 位小数');
    return transferLine(now, key => user.canViewField(kind + 'Line', key), key => user.canEditField(kind + 'LineCreate', key), qty);
  });
}
