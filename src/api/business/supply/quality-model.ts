import Decimal from 'decimal.js';
import type { Id } from '/@/types/id';
import { useUserStore } from '/@/store/modules/system/user';
import { displayDecimal } from '/@/lib/decimal';
import { SUPPLY_INSPECTION_TYPE_ENUM } from '/@/constants/business/supply/quality/quality-const';
import { configs, labels, nextActions, states } from '/@/api/business/supply/supply-meta';
import type { SupplyRow } from '/@/api/business/supply/supply-api';

export type InspectionKind = 'FabricQuality' | 'AccessoryQuality';
export type InspectionDraft = Record<string, string | undefined | null> & {
  inspectorId?: Id;
  sourceId?: Id;
  inspectionType?: string;
};
export const inspectionLabels: Record<string, string> = {
  ...labels, number: '检验单号', bizDate: '检验日期', sourceId: '收货单', quantity: '本批数量', party: '供应商',
};
export const inspectionNumbers = ['quantity', 'sampleQuantity', 'rejected', 'accepted'];
const receiptFields = ['materialId', 'unit', 'spec', 'color', 'purchaseId', 'batch', 'warehouseId', 'party'];
export const limit: Record<string, number> = { inspectionItems: 2000, defect: 500, remark: 1000 };

export function inspectionDisplay(row: SupplyRow, key: string) {
  const value = row[key];
  if (key === 'status') return states[row.status] ?? '—';
  if (key === 'inspectionType') return Object.values(SUPPLY_INSPECTION_TYPE_ENUM).find((item) => item.value === value)?.desc ?? '—';
  if (key.endsWith('Id')) {
    const label = row[key + 'Label'];
    return typeof label === 'string' && label && label !== value ? label : '—';
  }
  if (inspectionNumbers.includes(key)) return displayDecimal(value);
  if (typeof value !== 'string' || !value) return '—';
  return key.endsWith('Time') ? value.replace('T', ' ') : value;
}

export function inspectionAccess(kind: InspectionKind) {
  const user = useUserStore();
  const fabric = kind === 'FabricQuality';
  const resource: `supply${InspectionKind}` = fabric ? 'supplyFabricQuality' : 'supplyAccessoryQuality';
  const purchase = fabric ? 'fabricPurchase' : 'accessoryPurchase';
  const material = fabric ? 'materialItem' : 'materialAccessory';
  const meta = configs[kind];
  const can = (action: string) => user.permissionsReady && user.hasPermission('supply:' + kind.toLowerCase() + ':' + action);
  const fields = (name: string, ...keys: string[]) => keys.every((key) => user.canViewField(name, key));
  const canReadMaterial = () => user.hasPermission(fabric ? 'material:item:query' : 'material:accessory:query') && fields(material, 'code', 'name');
  const canReadPurchase = () =>
    user.hasPermission('order:' + purchase.toLowerCase() + ':query') &&
    fields(purchase, 'orderNo', 'lines', 'status') && fields(purchase + 'Line', 'itemId', 'quantity', 'itemName');
  const canReadSource = () => user.hasPermission('supply:receipt:query') && fields('supplyReceipt', 'number', 'status', 'quantity', 'materialId') &&
    canReadMaterial() && canReadPurchase();
  function view(key: string) {
    if (!can('query') || !meta.read.includes(key) || !fields(resource, key)) return false;
    if (receiptFields.includes(key) && (!canReadSource() || !fields('supplyReceipt', key))) return false;
    if (key === 'inspectorId') return user.hasPermission('system:user:query') && fields('systemUser', 'realName');
    if (key === 'sourceId') return canReadSource();
    if (key === 'warehouseId') return viewWarehouse();
    if (key === 'party') return fields(purchase, 'partyId') && user.hasPermission('partner:supplier:query') && fields('partnerSupplier', 'name');
    if (key === 'color') return fields(purchase + 'Line', 'color', 'colorCode');
    if (key === 'spec') return fields(purchase + 'Line', 'spec');
    if (key === 'unit') return fields(purchase + 'Line', 'unitName');
    return true;
  }
  function editable(row?: SupplyRow) {
    return can('transfer') && view('status') && (row ? row.status === 'DRAFT' && can('update') : can('add'));
  }
  const write = (key: string, row?: SupplyRow) => editable(row) && meta.write.includes(key) && view(key) &&
    (key !== 'sourceId' || viewWarehouse()) && user.canEditField(resource + (row ? '' : 'Create'), key);
  function viewWarehouse() {
    return user.hasPermission('basic:warehouse:query') && fields('basicWarehouse', 'name', 'code');
  }
  const operations = (row?: SupplyRow) => row && view('status') ? nextActions(meta, row.status).filter(can) : [];
  return { user, resource, meta, can, view, editable, write, operations } as const;
}

export function inspectionValue(key: string, draft: InspectionDraft) {
  const value = draft[key]?.trim();
  if (!value) return null;
  return inspectionNumbers.includes(key) ? displayDecimal(value) : value;
}

export function inspectionChanges(kind: InspectionKind, draft: InspectionDraft, initial: InspectionDraft | undefined, write: (key: string) => boolean) {
  const values: Record<string, string | null> = {};
  for (const key of configs[kind].write) {
    if (!write(key) || (key === 'sampleQuantity' && draft.inspectionType === 'FULL')) continue;
    const value = inspectionValue(key, draft);
    if (value !== (initial ? inspectionValue(key, initial) : null)) values[key] = value;
  }
  return values;
}

export function inspectionIssue(kind: InspectionKind, draft: InspectionDraft, initial: InspectionDraft | undefined, write: (key: string) => boolean, required: (key: string) => boolean) {
  const meta = configs[kind];
  for (const key of meta.write) {
    if (!write(key)) continue;
    const value = inspectionValue(key, draft);
    if (!value && required(key) && (meta.required.includes(key) || !initial || initial[key] || key === 'defect' || key === 'sampleQuantity'))
      return {key, message: '请填写' + inspectionLabels[key]};
    if (!value) continue;
    if (limit[key] && value.length > limit[key]) return {key, message: inspectionLabels[key] + '最多填写' + limit[key] + '字'};
    if (inspectionNumbers.includes(key)) {
      if (!/^\d{1,14}(\.\d{1,10})?$/.test(value)) return {key, message: inspectionLabels[key] + '应为非负数，最多14位整数、10位小数'};
      if (key !== 'rejected' && new Decimal(value).isZero()) return {key, message: inspectionLabels[key] + '须大于零'};
    }
  }
  const quantity = inspectionValue('quantity', draft);
  const sample = inspectionValue('sampleQuantity', draft);
  const rejected = inspectionValue('rejected', draft);
  const sampling = draft.inspectionType === 'SAMPLE';
  if (sampling && sample && quantity && (write('sampleQuantity') || write('quantity') || write('inspectionType')) && new Decimal(sample).gt(quantity))
    return {key: write('sampleQuantity') ? 'sampleQuantity' : 'quantity', message: '抽检数量不能超过本批数量'};
  const maximum = sampling ? sample : quantity;
  if (maximum && rejected && (write('rejected') || write(sampling ? 'sampleQuantity' : 'quantity') || write('inspectionType')) && new Decimal(rejected).gt(maximum))
    return {key: write('rejected') ? 'rejected' : sampling ? 'sampleQuantity' : 'quantity', message: '不合格数不能超过' + (sampling ? '抽检数量' : '本批数量')};
}
