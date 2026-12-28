import Decimal from 'decimal.js';
import { isFabric, kinds, type Kind, type Line, type Order } from '/@/api/business/order/order-api';

type Rights = {
  hasPermission(permission: string): boolean;
  canViewField(resource: string, field: string): boolean;
  canEditField(resource: string, field: string): boolean;
};

export function transferKinds(kind: Kind) {
  return {
    source: isFabric(kind) ? 'fabricRequisition' : 'accessoryRequisition',
    target: isFabric(kind) ? 'fabricPurchase' : 'accessoryPurchase',
  } as const;
}

export function canTransfer(kind: Kind, user: Rights, editing = false) {
  if (kind === 'productionOrder') return false;
  const { source, target } = transferKinds(kind);
  const view = (k: string) => user.canViewField(source + 'Line', k);
  const write = (k: string) => user.canViewField(target + 'Line', k) && user.canEditField(target + 'LineCreate', k);
  return (
    user.hasPermission(isFabric(kind) ? 'material:item:query' : 'material:accessory:query') &&
    ['code', 'name'].every((k) => user.canViewField(isFabric(kind) ? 'materialItem' : 'materialAccessory', k)) &&
    (editing ||
      (user.hasPermission('partner:supplier:query') &&
        user.canViewField('partnerSupplier', 'name') &&
        ['partyId', 'orderDate', 'deliveryDate'].every((k) => user.canViewField(target, k) && user.canEditField(target + 'Create', k)))) &&
    user.hasPermission(kinds[source].perm + ':transfer') &&
    user.hasPermission(kinds[source].perm + ':query') &&
    user.hasPermission(kinds[target].perm + ':query') &&
    user.hasPermission(kinds[target].perm + (editing ? ':update' : ':add')) &&
    ['status', 'orderNo', 'lines'].every((key) => user.canViewField(source, key)) &&
    ['quantity', 'itemId', 'purchasedQuantity'].every(view) &&
    ['itemCode', 'itemName'].some((key) => view(key) && user.canViewField(target + 'Line', key)) &&
    user.canViewField(target, 'lines') &&
    user.canEditField(target + (editing ? '' : 'Create'), 'lines') &&
    ['itemId', 'quantity', 'requisitionLineId'].every(write) &&
    user.canViewField(target + 'Line', 'requisitionNo')
  );
}

const Quantity = Decimal.clone({ precision: 60 });

export function remainingQty(row: Line) {
  if (row.purchasedQuantity == null || !row.quantity) return undefined;
  if (row.requisitionClosed) return '0';
  return Quantity.max(0, new Quantity(row.quantity).minus(row.purchasedQuantity)).toFixed();
}

export function validTransfer(quantity?: string | null, remaining?: string) {
  return !!quantity && !!remaining && new Quantity(quantity).gt(0) && new Quantity(quantity).lte(remaining);
}

// 采购侧只读来源快照。后端也按原申购明细键重新加载及校验。
export const boundFields = [
  'itemId',
  'spec',
  'color',
  'colorCode',
  'unitName',
  'productionNo',
  'po',
  'styleCode',
  'orderQty',
  'orderColorCode',
  'orderColor',
  'orderSize',
  'part',
  'singleQty',
  'usageUnit',
  'lossRate',
] as const;
export const sourceKeys = ['sourceOrderId', 'sourceOrderVersion', 'sourceBomId', 'sourceLineIds'] as const;

export function transferLine(
  source: Order,
  line: Line,
  quantity: string,
  view: (key: string) => boolean,
  write: (key: string) => boolean,
  priced: boolean
) {
  if (!line.id || !line.itemId || !source.orderNo || source.status !== 'APPROVED' || !validTransfer(quantity, remainingQty(line)))
    throw new Error('申购状态或本次采购量无效，请重新核对');
  const target: Line = { requisitionLineId: line.id, requisitionNo: source.orderNo, quantity };
  for (const key of boundFields) {
    if (line[key] == null || line[key] === '') continue;
    if (!view(key) || !write(key)) {
      if (['itemId', 'spec', 'color', 'colorCode', 'unitName', 'po'].includes(key) || (line.sourceOrderId && key === 'productionNo'))
        throw new Error('缺少物料或生产来源字段权限，请核对申购和采购权限');
      continue;
    }
    Reflect.set(target, key, line[key]);
  }
  if (source.requestType === 'ORDER' && !line.sourceOrderId) throw new Error('请核对关联生产订单的可见范围和字段权限');
  if (line.sourceOrderId) {
    if (!target.productionNo || !line.sourceBomId || line.sourceOrderVersion == null || !line.sourceLineIds?.length)
      throw new Error('生产单号、明细或订单 BOM 不完整，请核对来源权限');
    for (const key of sourceKeys) Reflect.set(target, key, line[key]);
  }
  for (const key of ['itemCode', 'itemName'] as const) if (view(key)) target[key] = line[key];
  // 数量相关的供应商数量、匹数等不可按整笔申购复制到分批采购。
  for (const key of [
    'dueDate',
    'plannedDueDate',
    'note',
    'purpose',
    'mateSource',
    'lineSeason',
    'lineWave',
    'width',
    'weight',
    'supplierItemCode',
    'supplierColorCode',
    'supplierColor',
    'supplierUnit',
    'unitRate',
    'minQty',
  ] as const) {
    if (view(key) && write(key) && line[key] != null) target[key] = line[key];
  }
  if (priced && view('price') && write('price')) target.price = line.price;
  return target;
}

export interface Transfer {
  source: Order;
  lines: Line[];
}
