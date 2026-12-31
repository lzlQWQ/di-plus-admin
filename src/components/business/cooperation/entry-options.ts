import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
import { can, canUsePick, canView, configs, cooperationApi, pickSources, type Kind, type Line, type Option } from '/@/api/business/cooperation/cooperation-api';
import { useUserStore } from '/@/store/modules/system/user';
import { displayDecimal } from '/@/lib/decimal';
import { text } from '/@/components/business/cooperation/components/detail-lines';
import { referenceId } from '/@/components/business/cooperation/references';

const ids = TABLE_ID_CONST.EMBEDDED;
const tables = {
  factoryId: ids.COOP_FACTORY_BROWSER, supplierId: ids.COOP_SUPPLIER_BROWSER, employeeId: ids.COOP_EMPLOYEE_BROWSER,
  processId: ids.COOP_PROCESS_BROWSER, contractId: ids.COOP_CONTRACT_BROWSER, productionId: ids.COOP_PRODUCTION_BROWSER,
  mpsId: ids.COOP_MPS_BROWSER, sourceId: ids.COOP_SOURCE_BROWSER, warehouseId: ids.COOP_WAREHOUSE_BROWSER,
  binId: ids.COOP_BIN_BROWSER, customerId: ids.COOP_CUSTOMER_BROWSER, styleId: ids.COOP_STYLE_BROWSER,
  materialId: ids.COOP_MATERIAL_BROWSER, skuId: ids.COOP_SKU_BROWSER, stockId: ids.COOP_STOCK_BROWSER,
};
type Field = keyof typeof tables;
export interface CooperationRequest {
  kind: 'cooperation';
  module: Kind;
  field: Field;
  parent?: string;
  warehouse?: string;
  material?: string;
  color?: string;
  size?: string;
}
export function entryTable(field: Field) {
  return tables[field];
}
export function entryNote({ module: kind, field }: CooperationRequest) {
  if (field === 'stockId' && canView(kind, 'available')) return '可用数量';
  if (field === 'sourceId' && configs[kind].outside) return '领料来源';
}
function supported(kind: Kind, field: string): field is Field {
  const config = configs[kind];
  if (!Object.prototype.hasOwnProperty.call(tables, field) || !(config.headers.includes(field) || config.columns.includes(field)) ||
      !canView(kind, field)) return false;
  if (field === 'productionId') return kind === 'process' && can(kind, 'transfer');
  if (field === 'mpsId') return can(kind, 'transfer') && canView(kind, 'productionLineId');
  if (field === 'sourceId' && config.outside) return config.sources.some(canUsePick);
  if (field === 'stockId' && ['fabricissue', 'accessoryissue'].includes(kind))
    return can(kind, 'transfer') && canView(kind, 'sourceLineId');
  return true;
}

// 复用单据自身的入口和父级约束，不以通用档案列表替代。物料计划及生产、来源明细仍由原选择器带入。
export function entryRequest(kind: Kind, field: string, row: Line, warehouse?: string): CooperationRequest | undefined {
  if (!supported(kind, field)) return;
  const request: CooperationRequest = { kind: 'cooperation', module: kind, field };
  if (field === 'binId' || field === 'stockId') {
    if (!referenceId(warehouse)) return;
    request.warehouse = warehouse;
  }
  if (field === 'stockId') {
    request.material = referenceId(row.materialId);
    if (!request.material) return;
    if (['fabricissue', 'accessoryissue'].includes(kind)) {
      request.parent = referenceId(row.sourceLineId);
      if (!request.parent) return;
    }
  }
  if (field === 'skuId' || field === 'mpsId') {
    request.parent = referenceId(field === 'skuId' ? row.styleId : row.productionId);
    if (!request.parent) return;
    if (field === 'skuId') {
      request.color = text(row.color);
      request.size = text(row.size);
    }
  }
  return request;
}

export function codeSearch(request: CooperationRequest) {
  return ['factoryId', 'warehouseId', 'binId', 'styleId', 'materialId'].includes(request.field) ||
    (request.field === 'supplierId' && useUserStore().canViewField('partnerSupplier', 'code'));
}
export function accepts(request: CooperationRequest, item: Option) {
  const { module: kind, field } = request;
  if (!supported(kind, field) || !referenceId(item.value) || !text(item.label)?.trim()) return false;
  if (field === 'skuId') return (!request.color || item.color === request.color) && (!request.size || item.size === request.size);
  if (field === 'sourceId' && configs[kind].outside) return pickSources.some(key => key === item.sourceKind && canUsePick(key));
  return true;
}

export async function entryOptions(request: CooperationRequest, keyword?: string) {
  const { module: kind, field, parent, warehouse, material, color, size } = request;
  if (!supported(kind, field)) return [];
  if ((field === 'mpsId' || field === 'skuId') && !referenceId(parent)) return [];
  if ((field === 'binId' || field === 'stockId') && !referenceId(warehouse)) return [];
  if (field === 'stockId' && (!referenceId(material) || (['fabricissue', 'accessoryissue'].includes(kind) && !referenceId(parent)))) return [];
  const { data } = await cooperationApi(kind).options(field, keyword?.trim() || color || size || '', parent, warehouse, material);
  return data.filter(item => accepts(request, item)).map(item => {
    let note: string | undefined;
    if (field === 'stockId' && item.available != null && canView(kind, 'available')) note = displayDecimal(item.available);
    if (field === 'sourceId' && configs[kind].outside) {
      const origin = pickSources.find(key => key === item.sourceKind);
      note = [origin && configs[origin].title, canView(kind, 'warehouseId') && text(item.warehouseName)].filter(Boolean).join(' · ');
    }
    return { id: item.value, label: item.label, cooperation: item, note };
  });
}
