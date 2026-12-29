import Decimal from 'decimal.js';
import { kinds, type Kind, type Line } from '/@/api/business/order/order-api';
import type { WarningCategory, WarningPurchase } from '/@/api/business/stock/warning-purchase-api';
import type { ReportField } from './report-fields';

type Rights = {
  hasPermission(permission: string): boolean;
  canViewField(resource: string, field: string): boolean;
  canEditField(resource: string, field: string): boolean;
};

export const warningKind = (category: WarningCategory) => (category === '面料' ? 'fabricPurchase' : 'accessoryPurchase');

export const warningFields = [
  'warehouseName',
  'category',
  'itemCode',
  'itemName',
  'unit',
  'balance',
  'reserved',
  'available',
  'lowerQuantity',
  'upperQuantity',
  'warningStatus',
] as const;

export function canMeasureWarning(user: Rights, category: WarningCategory, sourceView: (key: ReportField, category: WarningCategory) => boolean) {
  const kind = warningKind(category);
  return (
    user.hasPermission('stock:warning:purchase') &&
    user.hasPermission('stock:warning:query') &&
    user.hasPermission(kinds[kind].perm + ':query') &&
    warningFields.every((key) => sourceView(key, category)) &&
    ['transitQuantity', 'draftQuantity', 'suggestedQuantity', 'purchaseHistory'].every((key) => user.canViewField('stockWarning', key)) &&
    ['orderNo', 'status', 'warehouse', 'lines'].every((key) => user.canViewField(kind, key)) &&
    ['itemId', 'itemName', 'quantity', 'unitName'].every((key) => user.canViewField(kind + 'Line', key))
  );
}

export function canCreateWarning(user: Rights, kind: Kind, source: WarningPurchase) {
  const create = (resource: string, key: string) => user.canViewField(resource, key) && user.canEditField(resource + 'Create', key);
  return (
    warningKind(source.category) === kind &&
    user.hasPermission('stock:warning:purchase') &&
    user.hasPermission('stock:warning:query') &&
    user.hasPermission(kinds[kind].perm + ':query') &&
    user.hasPermission(kinds[kind].perm + ':add') &&
    user.hasPermission('partner:supplier:query') &&
    user.canViewField('partnerSupplier', 'name') &&
    ['partyId', 'orderDate', 'deliveryDate', 'warehouse', 'lines'].every((key) => create(kind, key)) &&
    ['itemId', 'quantity', 'unitName'].every((key) => create(kind + 'Line', key)) &&
    (!source.color || (create(kind + 'Line', 'color') && user.canViewField(kind + 'Line', 'colorCode'))) &&
    (!source.spec || create(kind + 'Line', 'spec')) &&
    (!source.materialBarcode || !source.color || create(kind + 'Line', 'colorCode')) &&
    !!source.itemId &&
    !!source.unit &&
    !!source.warehouseName &&
    !!source.suggestedQuantity &&
    new Decimal(source.suggestedQuantity).gt(0)
  );
}

export function warningLine(source: WarningPurchase): Line {
  return {
    itemId: source.itemId,
    itemCode: source.itemCode,
    itemName: source.itemName,
    unitName: source.unit,
    quantity: source.suggestedQuantity,
    ...(source.color ? { color: source.color } : {}),
    ...(source.spec ? { spec: source.spec } : {}),
    ...(source.materialBarcode && source.color ? { colorCode: source.color } : {}),
  };
}
