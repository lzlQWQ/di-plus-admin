import Decimal from 'decimal.js';
import type { SupplyRow } from './supply-api';
import { configs, labels, nextActions } from './supply-meta';
import { useUserStore } from '/@/store/modules/system/user';
import { displayDecimal } from '/@/lib/decimal';

import { deliverySourceReadable, deliverySourceWritable, type DeliveryKind } from './delivery-source';
export type { DeliveryKind } from './delivery-source';
export const deliveryKinds: DeliveryKind[] = ['FabricDelivery', 'AccessoryDelivery'];
export const deliveryActionsText = { barcode: '生成条码', split: '拆码拆批', sign: '签收送货', unsign: '撤销签收' };
export type DeliveryAction = keyof typeof deliveryActionsText;
export const isDelivery = (kind: string): kind is DeliveryKind => deliveryKinds.some((item) => item === kind);
export const deliveryLabels: Record<string, string> = {
  ...labels,
  number: '送货单号',
  bizDate: '送货日期',
  dueDate: '预计到货日期',
  quantity: '送货数量',
  party: '供应商',
  demand: '订单用料',
};
export const deliveryNumbers = ['quantity', 'giftQuantity', 'grossWeight', 'netWeight'];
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
    if (key === 'demand') return source() && fields(purchase + 'Line', 'productionNo') && fields(resource, 'purchaseId')
      && user.hasPermission('order:materialplan:query')
      && fields('materialPlanLine', 'itemId', 'itemName', 'sourceOrderNo', 'plannedQty', 'remainingQty');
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
  // 列表、打开面板和最终提交使用相同的送货及来源权限。查询批次不依赖新建收货或入库的权限。
  function showAction(action: DeliveryAction) {
    if (!can(action) || !['number', 'purchaseId', 'batch', 'quantity', 'status'].every(view)) return false;
    if (action === 'barcode') return view('deliveryBarcode');
    if (action === 'split') return create() && can('update') && can('barcode') && view('deliveryBarcode')
      && user.canEditField(resource, 'quantity');
    return view('signed') && user.hasPermission('supply:receipt:query') && user.hasPermission('supply:inbound:query')
      && fields('supplyReceipt', 'status', 'sourceId', 'warehouseId')
      && fields('supplyInbound', 'number', 'status', 'sourceId', 'warehouseId', 'materialId', 'purchaseId', 'quantity', 'batch')
      && user.hasPermission('basic:warehouse:query') && fields('basicWarehouse', 'code', 'name');
  }
  function canAct(action: DeliveryAction, row?: SupplyRow) {
    if (!row || !showAction(action)) return false;
    if (action === 'barcode' || action === 'split') return row.status === 'DRAFT' && !!row.deliveryBarcode === (action === 'split');
    return row.status === 'APPROVED' && (row.signed === '部分签收' || row.signed === (action === 'sign' ? '未签收' : '已签收'));
  }
  return { user, resource, meta, can, view, write, create, update, canImport, operations, receipt, showAction, canAct };
}

export function deliveryDisplay(row: SupplyRow, key: string) {
  if (deliveryNumbers.includes(key)) return displayDecimal(row[key]);
  if (key === 'deliveryImages') return row.deliveryImages ? '有图片' : '—';
  const value = row[key.endsWith('Id') || key === 'demand' ? key + 'Label' : key];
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
  if (draft.quantity?.trim() && draft.giftQuantity?.trim() && new Decimal(draft.giftQuantity.trim()).gt(draft.quantity.trim()))
    return '赠量不能超过送货总量';
  if (draft.grossWeight?.trim() && draft.netWeight?.trim() && new Decimal(draft.grossWeight.trim()).lt(draft.netWeight.trim()))
    return '毛重不能小于净重';
  if (draft.dueDate && draft.bizDate && draft.dueDate < draft.bizDate) return '预计到货日期不能早于送货日期';
}

// 与服务端一致，按累计权重四舍五入后取差，避免各行单独舍入产生尾差。
const AllocationDecimal = Decimal.clone({ precision: 60, rounding: Decimal.ROUND_HALF_UP });
export function deliveryAllocation(total: string | undefined, rows: DeliveryDraft[]) {
  const positive = (value: string) => /^\d{1,14}(\.\d{1,10})?$/.test(value) && new AllocationDecimal(value).gt(0);
  const weights = rows.map((row) => row.quantity?.trim() || '');
  if (!total || !positive(total) || !weights.length || !weights.every(positive)) return [];
  const denominator = weights.reduce((sum, weight) => sum.plus(weight), new AllocationDecimal(0));
  let cumulative = new AllocationDecimal(0);
  let allocated = new AllocationDecimal(0);
  return weights.map((weight) => {
    cumulative = cumulative.plus(weight);
    const target = cumulative.times(total).div(denominator).toDecimalPlaces(10);
    const amount = target.minus(allocated);
    allocated = target;
    return amount.toFixed();
  });
}

export function deliveryBatch(kind: DeliveryKind, rows: DeliveryDraft[], write: (field: string) => boolean, allocation?: string) {
  const meta = configs[kind];
  if (!rows.length || rows.length > 100) throw new Error('每次可登记 1 至 100 行');
  if (!meta.required.every(write)) throw new Error('缺少送货必填字段权限');
  const amounts = deliveryAllocation(allocation, rows);
  if (allocation && !amounts.length) throw new Error('分配总量和各行比例必须为正数，最多14位整数、10位小数');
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
    if (amounts[index] === '0') throw new Error(prefix + '提高分配总量或调整比例');
    const issue = deliveryIssue(amounts.length ? { ...values, quantity: amounts[index] } : values);
    if (issue) throw new Error('第 ' + (index + 1) + ' 行，' + issue);
    if (values.rollNumber) {
      const key = values.purchaseId + '/' + values.rollNumber.toLowerCase();
      if (rolls.has(key)) throw new Error(prefix + '核对同一采购明细下的重复卷号');
      rolls.add(key);
    }
    return { values };
  });
}
