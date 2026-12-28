import Decimal from 'decimal.js';
import type { SupplyRow } from './supply-api';
import { configs, labels, nextActions } from './supply-meta';
import { useUserStore } from '/@/store/modules/system/user';
import { displayDecimal } from '/@/lib/decimal';

import { deliverySourceReadable, deliverySourceWritable, type DeliveryKind } from './delivery-source';
export type { DeliveryKind } from './delivery-source';
export const deliveryKinds: DeliveryKind[] = ['FabricDelivery', 'AccessoryDelivery'];
export const isDelivery = (kind: string): kind is DeliveryKind => deliveryKinds.some((item) => item === kind);
export const deliveryLabels: Record<string, string> = {
  ...labels,
  number: '送货单号',
  bizDate: '送货日期',
  dueDate: '预计到货日期',
  quantity: '送货数量',
  party: '供应商',
};
export const deliveryNumbers = ['quantity', 'grossWeight', 'netWeight'];
export const deliverySourceKeys = ['number', 'status', 'purchaseId', 'quantity', 'batch', 'materialId'];

export function deliveryAccess(kind: DeliveryKind) {
  const user = useUserStore();
  const resource = ('supply' + kind) as 'supplyFabricDelivery' | 'supplyAccessoryDelivery';
  const meta = configs[kind];
  const purchase = kind === 'FabricDelivery' ? 'fabricPurchase' : 'accessoryPurchase';
  const can = (op: string) => user.permissionsReady && user.hasPermission('supply:' + kind.toLowerCase() + ':' + op);
  const fields = (name: string, ...keys: string[]) => keys.every((key) => user.canViewField(name, key));
  const source = () => deliverySourceReadable(user, kind);
  const writableSource = () => deliverySourceWritable(user, kind);
  function view(key: string) {
    if (!can('query') || !meta.read.includes(key) || !fields(resource, key)) return false;
    if (['purchaseId', 'materialId', 'color', 'unit', 'spec', 'party'].includes(key) && !source()) return false;
    if (key === 'party') return user.hasPermission('partner:supplier:query') && fields(purchase, 'partyId') && fields('partnerSupplier', 'name');
    if (key === 'color') return fields(purchase + 'Line', 'color', 'colorCode');
    if (key === 'unit') return fields(purchase + 'Line', 'unitName');
    if (key === 'spec') return fields(purchase + 'Line', 'spec');
    return true;
  }
  const write = (key: string) =>
    writableSource() && can('transfer') && can('add') && meta.write.includes(key) && view(key) && user.canEditField(resource + 'Create', key);
  const create = () => view('status') && meta.required.every(write);
  const update = (row: SupplyRow) => row.status === 'DRAFT' && view('status') && can('transfer') && can('update') && writableSource();
  const canImport = () => can('import') && create();
  const operations = (r?: SupplyRow) => (r && view('status') ? nextActions(meta, r.status).filter(can) : []);
  const receipt = () =>
    deliverySourceKeys.every(view) &&
    ['query', 'add', 'transfer'].every((op) => user.hasPermission('supply:receipt:' + op)) &&
    [...configs.Receipt.required, 'sourceId'].every((key) => fields('supplyReceipt', key) && user.canEditField('supplyReceiptCreate', key)) &&
    user.hasPermission('basic:warehouse:query') &&
    fields('basicWarehouse', 'name', 'code');
  return { user, resource, meta, can, view, write, create, update, canImport, operations, receipt };
}

export function deliveryDisplay(row: SupplyRow, key: string) {
  if (deliveryNumbers.includes(key)) return displayDecimal(row[key]);
  const value = row[key.endsWith('Id') ? key + 'Label' : key];
  if (typeof value !== 'string' || !value || (key.endsWith('Id') && value === row[key])) return '—';
  return key.endsWith('Time') ? value.replace('T', ' ') : value;
}

export type DeliveryDraft = Record<string, string | null | undefined>;
export function deliveryIssue(draft: DeliveryDraft) {
  if ((draft.rollNumber?.trim().length || 0) > 64) return '卷号最多64个字符';
  for (const key of deliveryNumbers) {
    const value = draft[key]?.trim();
    if (value && !/^\d{1,14}(\.\d{1,10})?$/.test(value)) return deliveryLabels[key] + '应为非负数，最多14位整数、10位小数';
  }
  if (draft.quantity?.trim() && !new Decimal(draft.quantity.trim()).gt(0)) return '送货数量必须大于零';
  if (draft.grossWeight?.trim() && draft.netWeight?.trim() && new Decimal(draft.grossWeight.trim()).lt(draft.netWeight.trim()))
    return '毛重不能小于净重';
  if (draft.dueDate && draft.bizDate && draft.dueDate < draft.bizDate) return '预计到货日期不能早于送货日期';
}

export function deliveryBatch(kind: DeliveryKind, rows: DeliveryDraft[], write: (field: string) => boolean) {
  const meta = configs[kind];
  if (!rows.length || rows.length > 100) throw new Error('每次可登记 1 至 100 行');
  if (!meta.required.every(write)) throw new Error('缺少送货必填字段权限');
  const rolls = new Set<string>();
  return rows.map((row, index) => {
    const values: Record<string, string> = {};
    for (const key of meta.write) {
      const value = row[key]?.trim();
      if (value && write(key)) values[key] = value;
    }
    const prefix = '第 ' + (index + 1) + ' 行，请';
    const missing = meta.required.find((key) => !values[key]);
    if (missing) throw new Error(prefix + '填写' + deliveryLabels[missing]);
    const issue = deliveryIssue(values);
    if (issue) throw new Error('第 ' + (index + 1) + ' 行，' + issue);
    if (values.rollNumber) {
      const key = values.purchaseId + '/' + values.rollNumber.toLowerCase();
      if (rolls.has(key)) throw new Error(prefix + '核对同一采购明细下的重复卷号');
      rolls.add(key);
    }
    return { values };
  });
}
