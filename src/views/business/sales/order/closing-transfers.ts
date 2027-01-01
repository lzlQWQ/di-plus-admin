import type { Id } from '/@/types/id';
import type { SalesClosingTransfer, SalesOrder } from '/@/api/business/sales/order/order-model';

type StockCheck = (kind: 'allocate' | 'transfer', field: string) => boolean;

/** 沿用交付跟踪的销售、客户及规格范围，另验两个原单的来源、调出仓和调入仓。 */
export function canTraceClosing(
  order: SalesOrder | undefined,
  mayDeliver: boolean,
  view: (field: string) => boolean,
  stock: StockCheck,
) {
  if (!mayDeliver || !order?.id || !order.lines?.some((line) => line.id && line.lineClosed === 'true')) return false;
  if (!['number', 'status', 'lines', 'customerId', 'quantity', 'skuId', 'po', 'lineClosed', 'used', 'available'].every(view)) return false;
  const fields = ['number', 'status', 'lines', 'warehouseId', 'quantity', 'lotId', 'skuId', 'po'];
  return [...fields, 'customerId', 'salesLineId'].every((key) => stock('allocate', key))
    && [...fields, 'targetWarehouseId'].every((key) => stock('transfer', key));
}

const labels = { DRAFT: '草稿', APPROVED: '已审核', POSTED: '已过账', VOID: '已作废' } as const;
const version = (value: number) => Number.isSafeInteger(value) && value >= 0;
const key = (id?: Id): id is Id => typeof id === 'string' && /^[1-9][0-9]*$/.test(id);
const text = (value: string) => typeof value === 'string' && value.trim().length > 0;

/** 仅按真实库存状态提示办理顺序，未操作草稿在恢复时由服务端原子处理。 */
function handling(row: SalesClosingTransfer) {
  switch (row.transferStatus) {
    case 'POSTED': return '先冲销调拨，再作废调拨';
    case 'APPROVED': return '先作废已审核调拨';
    case 'VOID': return '调拨已作废，核对原批次可用量';
    case 'DRAFT': return row.transferVersion === 0 ? '恢复明细时一并作废未处理草稿' : '先作废已处理草稿';
  }
}

/** 按原单顺序定位，禁止将筛选后的序号、同款同色或旧版本数据当成销售行。 */
export function closingRows(order: SalesOrder, rows: SalesClosingTransfer[]) {
  if (!version(order.version) || !order.lines?.length || !Array.isArray(rows)) return;
  const positions = new Map<Id, number>();
  for (const [index, line] of order.lines.entries()) {
    if (!key(line.id) || positions.has(line.id)) return;
    positions.set(line.id, index + 1);
  }
  const allocations = new Set<Id>();
  const transfers = new Set<Id>();
  // 同一行可能拆至多张配货，跨组共享销售行时应合并核对，避免只勾选第一张配货。
  const related = new Map<Id, Set<Id>>();
  for (const row of rows) {
    if (!row || row.orderVersion !== order.version || !key(row.allocationId) || !key(row.transferId)
      || row.allocationId === row.transferId || allocations.has(row.allocationId) || transfers.has(row.transferId)
      || allocations.has(row.transferId) || transfers.has(row.allocationId)
      || !text(row.allocationNumber) || !text(row.transferNumber) || !version(row.allocationVersion)
      || !version(row.transferVersion) || !Object.prototype.hasOwnProperty.call(labels, row.transferStatus)
      || !Array.isArray(row.lineIds) || !row.lineIds.length || new Set(row.lineIds).size !== row.lineIds.length) return;
    allocations.add(row.allocationId);
    transfers.add(row.transferId);
    const union = new Set<Id>();
    for (const id of row.lineIds) {
      const position = positions.get(id);
      if (!position || order.lines[position - 1]?.lineClosed !== 'true') return;
      union.add(id);
      related.get(id)?.forEach((value) => union.add(value));
    }
    union.forEach((id) => related.set(id, union));
  }
  const sequence = (ids: Iterable<Id>) => Array.from(ids, (id) => positions.get(id)!).sort((a, b) => a - b).join('、');
  return rows.map((row) => ({
    allocationId: row.allocationId,
    allocationNumber: row.allocationNumber,
    transferId: row.transferId,
    transferNumber: row.transferNumber,
    state: labels[row.transferStatus],
    ownLines: sequence(row.lineIds),
    together: sequence(related.get(row.lineIds[0])!),
    handling: handling(row),
  }));
}

export type ClosingRow = NonNullable<ReturnType<typeof closingRows>>[number];
