import Decimal from 'decimal.js';
import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
import { useUserStore } from '/@/store/modules/system/user';
import { displayDecimal } from '/@/lib/decimal';
import { skuAccess } from '/@/components/business/product/sku/access';
import type { Action, SalesOrder, SalesLine } from '/@/api/business/sales/order/order-model';

export const meta = {
  resource: 'salesOrder',
  title: '销售订单',
  permission: 'sales:order:',
  tableId: TABLE_ID_CONST.BUSINESS.SALES_ORDER,
  required: ['customerId', 'date', 'dueDate', 'lines', 'skuId', 'quantity'],
  headers: ['customerId', 'shop', 'date', 'dueDate', 'remark'],
} as const;
export const states: Record<string, string> = { DRAFT: '草稿', APPROVED: '已审核', CLOSED: '已结案', VOID: '已作废' };
export const colors: Record<string, string> = { DRAFT: 'gold', APPROVED: 'processing', CLOSED: 'success', VOID: 'default' };
export const actions: Record<Action, string> = { approve: '审核', unapprove: '反审核', close: '关闭余量', reopen: '恢复余量', void: '作废' };
export const fromStatus: Record<Action, string> = { approve: 'DRAFT', unapprove: 'APPROVED', close: 'APPROVED', reopen: 'CLOSED', void: 'DRAFT' };
export const operations = Object.keys(actions) as Action[];
export const titles: Record<string, string> = {
  number: '销售单号',
  status: '状态',
  customerId: '客户',
  shop: '店铺',
  date: '开单日期',
  dueDate: '交货日期',
  remark: '备注',
  totalQuantity: '合计数量',
  totalAmount: '合计金额',
  lines: '销售明细',
  skuId: '款号 · 款色 · 尺码 / 条码',
  po: 'PO',
  quantity: '数量',
  price: '单价',
  amount: '金额',
  used: '已占用',
  available: '可配货',
  lineRemark: '明细备注',
  createTime: '创建时间',
  updateTime: '更新时间',
  extensions: '动态字段',
};
export const customerParams = { salesField: 'customerId' as const };
export const skuParams = { salesField: 'skuId' as const };
export const auditKeys = ['createTime', 'updateTime'] as const;
export function auditTime(value?: string | null) {
  return value?.replace(/^(\d{4}-\d{2}-\d{2})T/, '$1 ') || '—';
}
export const lineKeys = ['skuId', 'po', 'quantity', 'price', 'lineRemark'] as const;
export const lineColumns = ['skuId', 'po', 'quantity', 'used', 'available', 'price', 'amount', 'lineRemark'];
export const numeric = new Set(['quantity', 'price', 'amount', 'used', 'available', 'totalQuantity', 'totalAmount']);
export const labelKey = (field: string) => (field === 'customerId' ? 'customerName' : field);
export const mandatory = (field: string) => meta.required.some((k) => k === field);

export function useSalesAccess() {
  const user = useUserStore();
  const can = (op: string) =>
    user.permissionsReady && user.hasPermission(meta.permission + 'query') && (op === 'query' || user.hasPermission(meta.permission + op));
  const sku = skuAccess('productBarcode', user);
  function view(field: string): boolean {
    if (!can('query') || !user.canViewField(meta.resource, field)) return false;
    if (lineColumns.includes(field) && !view('lines')) return false;
    switch (field) {
      case 'customerId':
        return user.hasPermission('customer:archive:query') && user.canViewField('customer', 'name');
      case 'skuId':
        return (['itemId', 'itemColorId', 'itemSizeId'] as const).every(sku.view);
      case 'totalQuantity':
        return view('skuId') && view('quantity');
      case 'used':
        return view('quantity');
      case 'totalAmount':
        return view('skuId') && view('quantity') && view('price');
      case 'amount':
        return view('quantity') && view('price');
      case 'available':
        return view('status') && view('used');
      default:
        return true;
    }
  }
  function write(field: string, creating: boolean) {
    const line = lineKeys.some((k) => k === field);
    if (!(field === 'lines' || line || meta.headers.some((k) => k === field)) || !can(creating ? 'add' : 'update') || !view(field)) return false;
    const resource = meta.resource + (creating ? 'Create' : '');
    return user.canEditField(resource, field) && (!line || user.canEditField(resource, 'lines'));
  }
  const missing = () => [...meta.required.filter((key) => !write(key, true)), ...(view('status') ? [] : ['status'])];
  const canImportOrder = () => can('import') && !missing().length && sku.view('barcode');
  const hasSources = (row: SalesOrder) =>
    view('customerId') && !!row.customerId && view('skuId') && !!row.lines?.length && row.lines.every((line) => !!line.skuId);
  const authorized = (op: Action | 'transfer') =>
    can(op) && ['status', 'customerId', 'skuId'].every(view) && (op !== 'transfer' || (view('number') && view('available')));
  function allowed(row: SalesOrder | undefined, op: Action | 'transfer') {
    return (
      !!row?.id &&
      row.version != null &&
      row.status === (op === 'transfer' ? 'APPROVED' : fromStatus[op]) &&
      authorized(op) &&
      !!row.customerId &&
      (!row.lines || hasSources(row))
    );
  }
  return { can, view, write, missing, authorized, allowed, hasSources, canImportOrder };
}

// 新增和编辑使用同一份白名单，保留有意义的零，仅显式移除时发送 null。
export function valuesChanged(row: Partial<SalesOrder> | SalesLine, old: Partial<SalesOrder> | SalesLine | undefined, keys: readonly string[]) {
  const patch: Record<string, string | null> = {};
  for (const key of keys) {
    const normalized = (value?: string | null) => (value?.trim() ? (numeric.has(key) ? displayDecimal(value.trim()) : value.trim()) : null);
    const current = normalized(Reflect.get(row, key));
    if (current !== normalized(old && Reflect.get(old, key))) patch[key] = current;
  }
  return patch;
}

export function numberIssue(text: string, key: 'quantity' | 'price') {
  if (!text && key === 'price') return;
  if (!/^\d{1,16}(?:\.\d{1,8})?$/.test(text)) return '请填非负数，最多 16 位整数、8 位小数';
  if (key === 'quantity' && !/[1-9]/.test(text)) return '数量须大于零';
}
const Money = Decimal.clone({ precision: 54 });
export function subtotal(row: SalesLine) {
  if (numberIssue(row.quantity ?? '', 'quantity') || numberIssue(row.price ?? '', 'price')) return;
  return new Money(row.quantity!).mul(row.price || '0').toFixed(10, Money.ROUND_HALF_UP);
}
export function amounts(lines: SalesLine[]) {
  const sum = (values: (string | undefined)[]) =>
    !values.length || values.some((v) => v == null) ? undefined : values.reduce((a, v) => a.plus(v!), new Money(0)).toFixed();
  return {
    totalQuantity: sum(lines.map((x) => (numberIssue(x.quantity ?? '', 'quantity') ? undefined : x.quantity))),
    totalAmount: sum(lines.map(subtotal)),
  };
}
export function quotaIds(rows: SalesLine[], chosen: string[]) {
  const ids = rows.filter((row) => row.id && row.available && new Money(row.available).gt(0)).map((row) => row.id!);
  if (chosen.length) return chosen.every((id) => ids.includes(id)) ? chosen : [];
  return ids;
}
