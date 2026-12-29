import Decimal from 'decimal.js';
import { isFabric, kinds, type Kind, type Line, type Order, type PurchaseSelection, type RequisitionPurchase } from '/@/api/business/order/order-api';
import type { SupplierChoice } from '/@/api/business/srm/selection/selection-model';
import type { Id } from '/@/types/id';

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

export type PurchaseChoice = Line & {
  id: Id;
  remaining: string;
  take: string | null;
  partyId?: Id;
  partyName?: string;
  selection?: PurchaseSelection;
  grade?: string;
};

export function selectionFields(choice: SupplierChoice, write: (key: string) => boolean): PurchaseSelection {
  if (choice.warning && choice.confirmed && !write('selectionConfirmed')) throw new Error('缺少低等级供应商确认权限');
  if (choice.limited && (!choice.reason?.trim() || !write('selectionReason'))) throw new Error('请核对限制合作选用原因及填写权限');
  return {
    selectionStamp: choice.stamp,
    ...(choice.warning && choice.confirmed ? { selectionConfirmed: true } : {}),
    ...(choice.limited ? { selectionReason: choice.reason?.trim() } : {}),
  };
}

/** 同一物料可以来自不同申购行，按本次勾选顺序逐行绑定，禁止用物料 ID 去重。 */
export function assignSelection(rows: PurchaseChoice[], choice: SupplierChoice, write: (key: string) => boolean) {
  const fields = selectionFields(choice, write);
  if (choice.lines.length !== rows.length || rows.some((r, i) => r.itemId !== choice.lines[i].itemId || !choice.lines[i].stamp))
    throw new Error('申购行或供货范围已改变，请重新选择供应商');
  rows.forEach((row, i) => {
    const line = choice.lines[i];
    row.partyId = choice.archiveId;
    row.partyName = choice.name;
    row.grade = line.grade === 'UNRATED' ? '未定级' : line.grade + ' 级';
    row.selection = {
      selectionStamp: line.stamp,
      ...(line.state === 'FORMAL' && !['S', 'A', 'B'].includes(line.grade) && fields.selectionConfirmed ? { selectionConfirmed: true } : {}),
      ...(line.state === 'LIMITED' ? { selectionReason: fields.selectionReason } : {}),
    };
  });
}

/** 限定提交内容，物料、价格、来源和余量在后端重新核实。 */
export function splitPurchaseInput(order: Order, chosen: PurchaseChoice[]): RequisitionPurchase {
  if (!order.id || !['APPROVED', 'FINANCED'].includes(order.status || '') || order.version == null || !chosen.length || chosen.length > 500)
    throw new Error('请刷新申购后重新选单');
  const seen = new Set<Id>();
  const lines = chosen.map((row) => {
    if (!row.partyId) throw new Error('请为每条勾选的申购明细选择供应商');
    if (seen.has(row.id) || !row.take || row.purchasedQuantity == null || !validTransfer(row.take, remainingQty(row)))
      throw new Error('申购明细重复或采购量无效，请核对后重试');
    seen.add(row.id);
    return { id: row.id, partyId: row.partyId, quantity: row.take, purchasedQuantity: row.purchasedQuantity, ...row.selection };
  });
  return { id: order.id, version: order.version, lines };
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
  priced: boolean,
  targetParty: Id | null = source.partyId ?? null
) {
  if (
    !line.id ||
    !line.itemId ||
    !source.orderNo ||
    !['APPROVED', 'FINANCED'].includes(source.status || '') ||
    !validTransfer(quantity, remainingQty(line))
  )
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
  ] as const) {
    if (view(key) && write(key) && line[key] != null) target[key] = line[key];
  }
  // 只有原单头、行建议和采购目标供应商一致时，才可复用原供应商的单价、货号及换算。
  if (!targetParty || source.partyId !== targetParty || (line.suggestedSupplierId && line.suggestedSupplierId !== targetParty)) return target;
  for (const key of [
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
