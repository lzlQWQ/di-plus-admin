import { canQueryItem } from '/@/api/business/product/item/item-stage';
import { computed } from 'vue';
import { useReferenceFields } from '/@/components/business/design/reference-fields';
import { useUserStore } from '/@/store/modules/system/user';
import type { Kind, SheetRow } from '/@/api/business/order/order-api';
import type { Id } from '/@/types/id';

// 主键解释取决于实际单种。物料与款号可能拥有相同的字符串 ID。
const sources = {
  productItem: ['product:item', 'code', 'name'],
  productColor: ['product:color', 'code', 'name'],
  productSize: ['product:sizeGroup', 'code', 'name'],
  productBarcode: ['product:barcode'],
  materialItem: ['material:item', 'code', 'name'],
  materialAccessory: ['material:accessory', 'code', 'name'],
  partnerSupplier: ['partner:supplier', 'name'],
  partnerFactory: ['partner:factory', 'code', 'name'],
  customer: ['customer:archive', 'name'],
  basicCompany: ['basic:company', 'name'],
  basicCurrency: ['basic:currency', 'code', 'name'],
  apsNode: ['aps:node', 'name'],
  productionOrder: ['order:productionorder', 'orderNo'],
  fabricRequisition: ['order:fabricrequisition', 'orderNo'],
  accessoryRequisition: ['order:accessoryrequisition', 'orderNo'],
  salesOrder: ['sales:order', 'number'],
  basicWarehouse: ['basic:warehouse', 'name', 'code'],
  partnerSupplierAddress: ['partner:supplieraddress', 'supplierId', 'linkAddress'],
  basicContractTitle: ['basic:contractTitle', 'partyId', 'name'],
  basicCovenant: ['basic:covenant', 'name', 'covenantType', 'disabledFlag'],
  supplyBom: ['supply:bom', 'number'],
} as const;
export type OrderSource = keyof typeof sources;
type Access = Pick<ReturnType<typeof useUserStore>, 'permissionsReady' | 'hasPermission' | 'canViewField'>;
type Rows<Row> = () => readonly Row[];
type Key<Row> = (row: Row) => Id | null | undefined;
type Scope = () => boolean;

export function itemSource(kind: Kind): 'productItem' | 'materialItem' | 'materialAccessory' {
  switch (kind) {
    case 'productionOrder': return 'productItem';
    case 'fabricPurchase':
    case 'fabricRequisition': return 'materialItem';
    case 'accessoryPurchase':
    case 'accessoryRequisition': return 'materialAccessory';
  }
}

export function sourceVisible(user: Access, source: OrderSource) {
  const [permission, ...fields] = sources[source];
  if (!user.permissionsReady || !user.hasPermission(permission + ':query')) return false;
  if (source === 'productItem' && !canQueryItem(user)) return false;
  if (source === 'productBarcode') return canQueryItem(user) && user.canViewField('productItem', 'skus');
  return fields.every(key => user.canViewField(source, key));
}

export function useOrderColumns<Row extends object>(options: {
  source: OrderSource | (() => OrderSource | undefined);
  label: string;
  slot: string;
  rows: Rows<Row>;
  id: Key<Row>;
  enabled: Scope;
  view?: 'detail' | 'list';
}) {
  const user = useUserStore();
  const source = () => typeof options.source === 'function' ? options.source() : options.source;
  const enabled = computed(() => {
    const resource = source();
    return !!resource && sourceVisible(user, resource) && options.enabled();
  });
  const { columns, loading, failed } = useReferenceFields<Row>({
    ...options,
    source,
    enabled: () => enabled.value,
    rows: () => enabled.value ? options.rows() : [],
    id: row => enabled.value ? options.id(row) : undefined,
    view: options.view ?? 'detail',
  });
  // 远端列表不向单据查询接口发送其他档案的列键。
  return computed(() => !enabled.value || failed.value || loading.value ? [] : options.view === 'list'
    ? columns.value.map(column => ({ ...column, headerQuery: 'resize' as const }))
    : columns.value);
}

export function useLineItems<Row extends object>(kind: Kind, rows: Rows<Row>, id: Key<Row>, enabled: Scope) {
  const user = useUserStore();
  return useOrderColumns({
    source: itemSource(kind), label: kind === 'productionOrder' ? '款号' : '物料', slot: 'orderItem', rows, id,
    enabled: () => enabled() && user.hasPermission('order:' + kind.toLowerCase() + ':query') &&
      user.canViewField(kind, 'lines') && user.canViewField(kind + 'Line', 'itemId') &&
      ['itemCode', 'itemName'].some(key => user.canViewField(kind + 'Line', key)),
  });
}

// 混合物料必须同时有类别和档案键。两类用同一数值主键时也只能命中各自的列。
export function useMaterialColumns<Row extends object>(rows: Rows<Row>, id: Key<Row>, accessory: (row: Row) => boolean | undefined, enabled: Scope) {
  function part(flag: boolean) {
    const matching = computed(() => enabled() ? rows().filter(row => accessory(row) === flag && !!id(row)) : []);
    return useOrderColumns({
      source: flag ? 'materialAccessory' : 'materialItem', label: flag ? '辅料' : '面料', slot: flag ? 'accessory' : 'fabric',
      rows: () => matching.value,
      id: row => accessory(row) === flag ? id(row) : undefined,
      enabled: () => matching.value.length > 0,
    });
  }
  const fabric = part(false);
  const accessoryFields = part(true);
  return computed(() => [...fabric.value, ...accessoryFields.value]);
}

export function useSheetColumns<Row extends object>(
  rows: Rows<Row>, sheet: (row: Row) => SheetRow, group: () => string, visible: (field: string) => boolean, enabled: Scope
) {
  const user = useUserStore();
  const opened = () => enabled() && user.hasPermission('order:productionorder:query') && user.canViewField('productionOrder', group());
  const style = useOrderColumns({
    source: 'productItem', label: '款号', slot: 'style', rows, id: row => sheet(row).itemId,
    enabled: () => opened() && group() !== 'milestones' && visible('itemId') && visible('itemCode'),
  });
  const child = useOrderColumns({
    source: 'productItem', label: '领料子款', slot: 'childItem', rows, id: row => sheet(row).childItemId,
    enabled: () => opened() && group() === 'productionBom' && visible('childItemId') && user.canViewField('productItem', 'parts') &&
      rows().some(row => !!sheet(row).childItemId),
  });
  const material = useMaterialColumns(rows, row => sheet(row).materialId, row => sheet(row).accessoryFlag,
    () => opened() && group() === 'productionBom' && visible('accessoryFlag') && visible('materialId') &&
      (visible('materialCode') || visible('materialName')));
  const node = useOrderColumns({
    source: 'apsNode', label: '节点', slot: 'milestoneNode', rows, id: row => sheet(row).nodeId,
    enabled: () => opened() && group() === 'milestones' && visible('nodeId') && visible('nodeName'),
  });
  return computed(() => [...style.value, ...child.value, ...material.value, ...node.value]);
}
