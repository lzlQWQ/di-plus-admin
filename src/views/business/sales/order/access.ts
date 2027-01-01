import Decimal from 'decimal.js';
import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
import { useUserStore } from '/@/store/modules/system/user';
import { displayDecimal } from '/@/lib/decimal';
import { skuAccess } from '/@/components/business/product/sku/access';
import type { Id } from '/@/types/id';
import type { Action, LineAction, SalesCost, SalesDelivery, SalesOrder, SalesLine } from '/@/api/business/sales/order/order-model';

export const meta = {
  resource: 'salesOrder',
  title: '销售订单',
  permission: 'sales:order:',
  tableId: TABLE_ID_CONST.BUSINESS.SALES_ORDER,
  required: ['customerId', 'date', 'dueDate', 'lines', 'skuId', 'quantity'],
  headers: ['customerId', 'shop', 'date', 'dueDate', 'remark'],
} as const;
export const states: Record<string, string> = { DRAFT: '草稿', SUBMITTED: '已提交', APPROVED: '已审核', CLOSED: '已结案', VOID: '已作废' };
export const colors: Record<string, string> = { DRAFT: 'gold', SUBMITTED: 'blue', APPROVED: 'processing', CLOSED: 'success', VOID: 'default' };
export const actions: Record<Action, string> = {
  submit: '提交', withdraw: '撤回', approve: '审核', unapprove: '反审核', finance: '财审', unfinance: '撤销财审',
  close: '关闭余量', reopen: '恢复余量', void: '作废',
};
export const fromStatus: Record<Action, string> = {
  submit: 'DRAFT', withdraw: 'SUBMITTED', approve: 'DRAFT', unapprove: 'APPROVED', finance: 'APPROVED', unfinance: 'APPROVED',
  close: 'APPROVED', reopen: 'CLOSED', void: 'DRAFT',
};
export const lineActions: Record<LineAction, string> = {
  approveStyle: '按款审核', unapproveStyle: '按款撤审', closeLine: '关闭明细', reopenLine: '恢复明细',
  financeStyle: '按款财审', unfinanceStyle: '按款撤销财审',
};
const baseAction: Record<LineAction, Action> = {
  approveStyle: 'approve', unapproveStyle: 'unapprove', closeLine: 'close', reopenLine: 'reopen',
  financeStyle: 'finance', unfinanceStyle: 'unfinance',
};
export function reviewLabel(key: string, value?: string) {
  if (value == null) return '—';
  if (key === 'financeApproved' || key === 'styleFinanceApproved') return value === 'true' ? '已财审' : '未财审';
  if (key === 'styleApproved') return value === 'true' ? '已审核' : '待审核';
  return value === 'true' ? '已关闭' : '开放';
}
export const operations = Object.keys(actions) as Action[];
export const titles: Record<string, string> = {
  number: '销售单号',
  status: '状态',
  costs: '销售物料与费用',
  costMaterialId: '销售物料',
  costItem: '项目或用料部位',
  costQuantity: '成本数量',
  costPrice: '成本单价',
  costAmount: '成本金额',
  costRemark: '费用备注',
  costTotal: '成本合计',
  estimatedProfit: '预计利润',
  financeApproved: '财审状态',
  styleApproved: '款审状态',
  styleFinanceApproved: '款财审状态',
  lineClosed: '明细关闭',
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
export const lineColumns = ['skuId', 'po', 'styleApproved', 'styleFinanceApproved', 'lineClosed', 'quantity', 'used', 'available', 'price', 'amount', 'lineRemark'];
export const costKeys = ['costMaterialId', 'costItem', 'costQuantity', 'costPrice', 'costRemark'] as const;
export const numeric = new Set(['quantity', 'price', 'amount', 'used', 'available', 'totalQuantity', 'totalAmount', 'costQuantity', 'costPrice', 'costAmount']);
export const labelKey = (field: string) => (field === 'customerId' ? 'customerName' : field);
export const mandatory = (field: string) => meta.required.some((k) => k === field);

/** 整单用空数组表示。无效勾选不能退回整单，只把当前单真实行键交给服务端按款归组。 */
export function productionSelection(order: SalesOrder | undefined, checked: readonly Id[], canChoose: boolean): Id[] | undefined {
  if (!order?.id || order.version == null || !order.lines?.length || (order.status !== 'APPROVED' && order.status !== 'SUBMITTED')) return;
  if (!checked.length) return order.status === 'APPROVED' ? [] : undefined;
  const keys = new Set(checked);
  if (!canChoose || keys.size !== checked.length || keys.size > 500) return;
  const selected = order.lines.filter((line) => line.id && keys.has(line.id));
  if (selected.length !== checked.length || selected.some((line) => line.styleApproved !== 'true' || line.lineClosed !== 'false')) return;
  const ids = selected.map((line) => line.id!);
  return new Set(ids).size === keys.size ? ids : undefined;
}

export function useSalesAccess() {
  const user = useUserStore();
  const can = (op: string) =>
    user.permissionsReady && user.hasPermission(meta.permission + 'query') && (op === 'query' || user.hasPermission(meta.permission + op));
  const sku = skuAccess('productBarcode', user);
  function view(field: string): boolean {
    if (!can('query') || !user.canViewField(meta.resource, field)) return false;
    if (lineColumns.includes(field) && !view('lines')) return false;
    switch (field) {
      case 'costMaterialId':
        return view('costs') && ['item', 'accessory'].some((type) =>
          user.hasPermission('material:' + type + ':query') && ['code', 'name'].every((key) =>
            user.canViewField(type === 'item' ? 'materialItem' : 'materialAccessory', key)));
      case 'costItem':
      case 'costQuantity':
      case 'costPrice':
      case 'costRemark':
        return view('costs');
      case 'costAmount':
      case 'costTotal':
        return view('costQuantity') && view('costPrice');
      case 'estimatedProfit':
        return view('totalAmount') && view('costTotal');
      case 'customerId':
        return user.hasPermission('customer:archive:query') && user.canViewField('customer', 'name');
      case 'skuId':
        return (['itemId', 'itemColorId', 'itemSizeId'] as const).every(sku.snapshot);
      case 'totalQuantity':
        return view('skuId') && view('quantity');
      case 'used':
        return view('quantity');
      case 'totalAmount':
        return view('skuId') && view('quantity') && view('price');
      case 'amount':
        return view('quantity') && view('price');
      case 'available':
        return view('lineClosed') && view('used');
      case 'styleApproved':
      case 'lineClosed':
      case 'financeApproved':
        return view('status');
      case 'styleFinanceApproved':
        return view('financeApproved');
      default:
        return true;
    }
  }
  function write(field: string, creating: boolean) {
    if (field === 'skuId' && !sku.can('query')) return false;
    if (field === 'costs' || costKeys.some((key) => key === field)) {
      const resource = meta.resource + (creating ? 'Create' : '');
      return can(creating ? 'add' : 'update') && view(field) && user.canEditField(resource, 'costs') && user.canEditField(resource, field);
    }
    const line = lineKeys.some((k) => k === field);
    if (!(field === 'lines' || line || meta.headers.some((k) => k === field)) || !can(creating ? 'add' : 'update') || !view(field)) return false;
    const resource = meta.resource + (creating ? 'Create' : '');
    return user.canEditField(resource, field) && (!line || user.canEditField(resource, 'lines'));
  }
  const missing = () => [...meta.required.filter((key) => !write(key, true)), ...(view('status') ? [] : ['status'])];
  const canImportOrder = () => can('import') && !missing().length && sku.view('barcode');
  const hasSources = (row: SalesOrder) =>
    sku.can('query') && view('customerId') && !!row.customerId && view('skuId') && !!row.lines?.length && row.lines.every((line) => !!line.skuId);
  const authorized = (op: Action | 'transfer') =>
    sku.can('query') && can(op) && ['status', 'customerId', 'skuId'].every(view) && (op !== 'transfer' || (view('number') && view('available')))
    && (!['finance', 'unfinance'].includes(op) || (view('financeApproved') && view('totalAmount')));
  function mayReview(row: SalesOrder | undefined, op: LineAction) {
    if (!row?.id || row.version == null || !hasSources(row) || !can(op) || !authorized(baseAction[op])) return false;
    if (op === 'financeStyle' || op === 'unfinanceStyle') return row.status === 'APPROVED' && view('styleFinanceApproved');
    if (op === 'unapproveStyle' && row.status === 'APPROVED') return row.financeApproved !== 'true' && view('styleApproved');
    if (op === 'approveStyle' || op === 'unapproveStyle') return row.status === 'SUBMITTED' && view('styleApproved');
    return row.status === 'APPROVED' && view('lineClosed');
  }
  function allowed(row: SalesOrder | undefined, op: Action | 'transfer') {
    return (
      !!row?.id &&
      row.version != null &&
      (row.status === (op === 'transfer' ? 'APPROVED' : fromStatus[op]) || (op === 'approve' && row.status === 'SUBMITTED')) &&
      (op !== 'unfinance' || row.financeApproved === 'true') &&
      (!['finance', 'unapprove'].includes(op) || row.financeApproved !== 'true') &&
      (!['finance', 'unapprove'].includes(op) || !row.lines?.some((line) => line.styleFinanceApproved === 'true')) &&
      (!['approve', 'withdraw'].includes(op) || !row.lines?.some((line) => line.styleApproved === 'true')) &&
      authorized(op) &&
      !!row.customerId &&
      (!row.lines || hasSources(row))
    );
  }
  return { can, view, write, missing, authorized, allowed, mayReview, hasSources, canImportOrder };
}

// 新增和编辑使用同一份白名单，保留有意义的零，仅显式移除时发送 null。
export function valuesChanged(row: Partial<SalesOrder> | SalesLine | SalesCost, old: Partial<SalesOrder> | SalesLine | SalesCost | undefined, keys: readonly string[]) {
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
export function deliveryTotals(rows: readonly Pick<SalesDelivery, 'status' | 'quantity' | 'kind'>[]) {
  const total = (kind: SalesDelivery['kind']) => rows.reduce((sum, row) =>
    row.status === 'POSTED' && row.kind === kind ? sum.plus(row.quantity) : sum, new Money(0));
  const out = total('sale');
  const returned = total('salereturn');
  return { out: out.toFixed(), returned: returned.toFixed(), net: out.minus(returned).toFixed() };
}
export function costSummary(costs: SalesCost[], amount?: string) {
  if (!costs.length || costs.some((row) => !row.costPrice || numberIssue(row.costPrice, 'price') || numberIssue(row.costQuantity ?? '', 'quantity'))) {
    return {};
  }
  const total = costs.reduce((sum, row) => sum.plus(subtotal({ quantity: row.costQuantity, price: row.costPrice })!), new Money(0));
  return { costTotal: total.toFixed(), estimatedProfit: amount == null ? undefined : new Money(amount).minus(total).toFixed() };
}
export function quotaIds(rows: SalesLine[], chosen: string[]) {
  const ids = rows.filter((row) => row.id && row.available && new Money(row.available).gt(0)).map((row) => row.id!);
  if (chosen.length) return chosen.every((id) => ids.includes(id)) ? chosen : [];
  return ids;
}
