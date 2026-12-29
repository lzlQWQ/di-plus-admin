import { can, canView, canViewRemainder, canWrite, configs, type Kind, type DocumentRow, type DispatchAction } from '/@/api/business/stock/stock-api';
import { useUserStore } from '/@/store/modules/system/user';
import { skuAccess } from '/@/components/business/product/sku/access';
import { customerPriceAccess } from '/@/components/business/product/sku/customer-price-access';

// 新建、复制和整单导入都要满足同一组必填字段。独立入库和安全库存可任选物料或成品。
export function canCreateStock(kind: Kind) {
  const writable = (field: string) => canWrite(kind, field, true);
  if (!can(kind, 'add') || !canView(kind, 'status') || !['lines', ...configs[kind].required].every(writable)) return false;
  if (kind === 'selfin') return writable('skuId');
  return !!configs[kind].sourceKey || writable('materialId') || (writable('styleId') && (kind !== 'otherin' || writable('skuId')));
}

export function canAllocateSales() {
  return canCreateStock('allocate') && canWrite('allocate', 'salesLineId', true);
}

// 批量操作不继承单据普通编辑权，目标单据另按新增及转入字段复核。
export function canDispatch(kind: 'allocate' | 'sale', op: DispatchAction) {
  if (!can(kind, op) || !['status', 'warehouseId', 'customerId', 'lotId', 'lines', 'quantity'].every((key) => canView(kind, key))) return false;
  switch (op) {
    case 'ship':
    case 'pack':
      return kind === 'allocate' && !!transferTarget(kind) && (op === 'ship' || ['styleId', 'color', 'unit'].every((key) => canView(kind, key)));
    case 'relocate':
      return kind === 'allocate' && can(kind, 'close') && canCreateStock('transfer');
    case 'receive':
    case 'undoReceive':
      return kind === 'sale' && canView(kind, 'received');
    default:
      return kind === 'sale' && ['priceApproved', 'financeApproved', 'price', 'amount', 'totalAmount'].every((key) => canView(kind, key));
  }
}

export function dispatchEligible(op: DispatchAction, row: DocumentRow) {
  if (!row.id || row.version == null) return false;
  if (op === 'receive' || op === 'undoReceive') return row.status === 'POSTED' && row.received === (op === 'receive' ? 'false' : 'true');
  if (op === 'ship' || op === 'pack' || op === 'relocate') return row.status === 'POSTED';
  if (row.status !== 'POSTED' && row.status !== 'APPROVED') return false;
  return row.priceApproved === (op === 'priceReview' ? 'false' : 'true') && row.financeApproved === (op === 'undoFinanceReview' ? 'true' : 'false');
}

export function canPrintRoll() {
  return can('roll', 'export') && ['status', 'lines', 'barcode'].every((field) => canView('roll', field));
}

export function transferTarget(source: Kind) {
  const kind = source === 'allocate' ? 'sale' : source === 'sale' ? 'salereturn' : undefined;
  if (!kind || !canCreateStock(kind) || !canWrite(kind, 'sourceLineId', true) || !canViewRemainder(kind)) return;
  return { kind, label: source === 'allocate' ? '转销售出库' : '转客户退货' } as const;
}

export function transferIssue(rows: DocumentRow[]) {
  if (!rows.length || rows.some((r) => !r.id || r.status !== 'POSTED')) return '请勾选已过账单据';
  if (rows.length > 50) return '每次最多可选择 50 张单据';
  const [first] = rows;
  if (!first.warehouseId || !first.customerId || rows.some((r) => r.warehouseId !== first.warehouseId || r.customerId !== first.customerId))
    return '请勾选同一客户、同一仓库的单据';
}

export function canScanStock(kind: Kind) {
  if (kind === 'count' && !can(kind, 'scan')) return false;
  if (!configs[kind].pick || !['lotId', 'styleId', 'skuId', 'color', 'size'].every((key) => canView(kind, key))) return false;
  const user = useUserStore();
  if (!['color', 'size'].every((key) => user.canViewField('stockFinished', key))) return false;
  const rights = skuAccess('productBarcode', user);
  return (['barcode', 'barcodeApprovedFlag', 'disabledFlag', 'itemId', 'itemColorId', 'itemSizeId'] as const).every(rights.view);
}

export function canQuoteSale() {
  const user = useUserStore();
  const access = customerPriceAccess('customer', user);
  return access.can('quote') &&
    (['source', 'skuId', 'customerId', 'priceType', 'price', 'approvedFlag', 'effectiveFrom', 'effectiveTo', 'itemId', 'colorName', 'sizeName'] as const).every(access.view);
}
