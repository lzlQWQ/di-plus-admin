export type DeliveryKind = 'FabricDelivery' | 'AccessoryDelivery';
type Reader = {
  hasPermission: (code: string) => boolean;
  canViewField: (resource: string, field: string) => boolean;
};

// 只读查询按列裁剪。生成或刷新送货快照时，采购行的规格、颜色和供应商都必须可读。
export function deliverySourceReadable(user: Reader, kind: DeliveryKind) {
  const purchase = kind === 'FabricDelivery' ? 'fabricPurchase' : 'accessoryPurchase';
  const material = kind === 'FabricDelivery' ? 'materialItem' : 'materialAccessory';
  return (
    user.hasPermission('order:' + purchase.toLowerCase() + ':query') &&
    ['orderNo', 'status', 'lines'].every((key) => user.canViewField(purchase, key)) &&
    ['itemId', 'itemName', 'quantity'].every((key) => user.canViewField(purchase + 'Line', key)) &&
    user.hasPermission(kind === 'FabricDelivery' ? 'material:item:query' : 'material:accessory:query') &&
    ['code', 'name'].every((key) => user.canViewField(material, key))
  );
}

export function deliverySourceWritable(user: Reader, kind: DeliveryKind) {
  const purchase = kind === 'FabricDelivery' ? 'fabricPurchase' : 'accessoryPurchase';
  return (
    deliverySourceReadable(user, kind) &&
    ['unitName', 'color', 'colorCode', 'spec'].every((key) => user.canViewField(purchase + 'Line', key)) &&
    user.canViewField(purchase, 'partyId') &&
    user.hasPermission('partner:supplier:query') &&
    user.canViewField('partnerSupplier', 'name')
  );
}
