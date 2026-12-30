import { computed } from 'vue';
import { can, canView, configs, labelKey, type Kind, type Line, type Option } from '/@/api/business/stock/stock-api';
import { useUserStore } from '/@/store/modules/system/user';
import { useReferenceFields } from '/@/components/business/design/reference-fields';
import { stockParentId, text } from './components/detail-lines';

// 表头和列名仅供展示。引用取原始主键，不能以仓库名、历史单号或当前表格行号代替。
type Link = { field: string; source: string; label: string; material?: 'fabric' | 'accessory' };
function headers(kind: Kind): Link[] {
  return [
    { field: 'warehouseId', source: 'basicWarehouse', label: configs[kind].warehouseTransfer ? '调出仓库' : '仓库' },
    { field: 'targetWarehouseId', source: 'basicWarehouse', label: '调入仓库' },
    { field: 'customerId', source: 'customer', label: '客户' },
    { field: 'factoryId', source: 'partnerFactory', label: '加工厂' },
  ];
}
function details(kind: Kind): Link[] {
  return [
    { field: 'styleId', source: 'productItem', label: '款号' },
    { field: 'materialId', source: 'materialItem', label: '面料', material: 'fabric' },
    { field: 'materialId', source: 'materialAccessory', label: '辅料', material: 'accessory' },
    { field: 'progressId', source: 'supplyProgress', label: '报工' },
    { field: 'dispatchId', source: 'dispatchJob', label: '签收交接单' },
    { field: 'binId', source: 'basicLocation', label: configs[kind].warehouseTransfer ? '调出货位' : '货位' },
    { field: 'targetBinId', source: 'basicLocation', label: '调入货位' },
    { field: 'mpsLineId', source: 'mpsOrder', label: '制单' },
    { field: 'salesLineId', source: 'salesOrder', label: '销售订单' },
    kind === 'sale'
      ? { field: 'sourceLineId', source: 'stockAllocate', label: '配货单' }
      : { field: 'sourceLineId', source: 'stockSale', label: '销售出库单' },
  ];
}

// materialId 在一列内复用两种物料，不能因为允许查看其中一种就读取另一种。
function readable(kind: Kind, link: Link, row?: Line) {
  if (!canView(kind, link.field, row)) return false;
  if (!link.material) return true;
  if (row && (row.materialType !== link.material || row.styleId)) return false;
  const fabric = link.material === 'fabric';
  if (fabric ? !!configs[kind].ledger || kind === 'frame' : kind === 'roll') return false;
  if ((kind === 'transfer' || kind === 'count') && !can(kind, link.material)) return false;
  const user = useUserStore();
  return user.hasPermission(fabric ? 'material:item:query' : 'material:accessory:query') &&
    ['code', 'name'].every(field => user.canViewField(link.source, field));
}

function linkedId(link: Link, row: Line) {
  if (link.field === 'styleId' && row.materialId) return;
  if (link.field === 'salesLineId' || link.field === 'sourceLineId' || link.field === 'mpsLineId') {
    return stockParentId(row, link.field);
  }
  return text(row[link.field]);
}

// 整页共享每个来源的一次批读。仅对可见字段和当前页行取数，切换权限时旧列的读取函数也立即失效。
export function useStockReferences(
  kind: Kind, view: 'list' | 'detail', rows: () => readonly Line[], shown: (column: string) => boolean
) {
  const links = view === 'list' ? headers(kind) : details(kind);
  const groups = links.map(link => useReferenceFields<Line>({
    source: link.source, label: link.label, slot: 'stock-' + link.field, view, rows,
    enabled: () => {
      const key = view === 'list' ? labelKey(link.field)
        : configs[kind].sourceKey && ['styleId', 'materialId'].includes(link.field) ? 'product' : link.field;
      return shown(key) && readable(kind, link);
    },
    id: row => readable(kind, link, row) ? linkedId(link, row) : undefined,
  }));
  return computed(() => groups.flatMap(group => group.columns.value));
}

// 自定义下拉只给候选追加纯展示值，保持选中值、搜索文本和提交对象原样。
export function stockChoice(kind: Kind, field: string, row: Line, option?: Option) {
  const candidate = option && option.value !== row[field] ? option : undefined;
  const item = candidate ? { ...row, ...candidate, [field]: candidate.value } : row;
  if (field === 'materialId' && candidate) item.materialType = candidate.materialType;
  if (field === 'salesLineId' && candidate) item.salesOrderId = candidate.salesOrderId;
  if (field === 'skuId' && canView(kind, field, item)) {
    return { source: 'productBarcode', label: '款号', id: text(item.skuId) };
  }
  const key = field === 'materialBarcode' ? 'materialId' : field;
  const link = [...headers(kind), ...details(kind)].find(entry =>
    entry.field === key && (!entry.material || entry.material === item.materialType));
  if (!link || !readable(kind, link, item) || (field === 'materialBarcode' && !canView(kind, field, item))) return;
  return { source: link.source, label: link.label, id: linkedId(link, item) };
}
