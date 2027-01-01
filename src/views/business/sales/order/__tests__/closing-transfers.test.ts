import { describe, expect, it } from 'vitest';
import type { SalesOrder, SalesClosingTransfer } from '/@/api/business/sales/order/order-model';
import { canTraceClosing, closingRows } from '../closing-transfers';

const lineIds = ['9007199254741001', '9007199254741002', '9007199254741003', '9007199254741004', '9007199254741005'];
function order(): SalesOrder {
  return { id: '91', version: 7, lines: lineIds.map((id) => ({ id, skuId: '60', po: 'P', lineClosed: 'true' })) };
}
function pair(n: number, ...indexes: number[]): SalesClosingTransfer {
  return {
    orderVersion: 7, lineIds: indexes.map((index) => lineIds[index - 1]),
    allocationId: '90071992547420' + n, allocationNumber: 'PH-' + n, allocationVersion: 3,
    transferId: '90071992547430' + n, transferNumber: 'DB-' + n, transferVersion: 0, transferStatus: 'DRAFT',
  };
}

describe('销售明细结案调拨', () => {
  it('查询需要原交付跟踪和两张库存单字段，不能用单边权限补足', () => {
    const allow = () => true;
    expect(canTraceClosing(order(), true, allow, allow)).toBe(true);
    expect(canTraceClosing(order(), false, allow, allow)).toBe(false);
    expect(canTraceClosing(undefined, true, allow, allow)).toBe(false);
    expect(canTraceClosing({ ...order(), lines: [{ id: '91', lineClosed: 'false' }] }, true, allow, allow)).toBe(false);
    for (const field of ['number', 'status', 'lines', 'quantity', 'skuId', 'po', 'customerId', 'lineClosed', 'available', 'used']) {
      expect(canTraceClosing(order(), true, (key) => key !== field, allow)).toBe(false);
    }
    for (const kind of ['allocate', 'transfer']) {
      const unique = kind === 'allocate' ? ['customerId', 'salesLineId'] : ['targetWarehouseId'];
      for (const field of ['number', 'status', 'lines', 'warehouseId', 'quantity', 'lotId', 'skuId', 'po', ...unique]) {
        expect(canTraceClosing(order(), true, allow, (name, key) => name !== kind || key !== field)).toBe(false);
      }
    }
  });

  it('同一规格与 PO 的大主键不舍入，交叉配货合并传递范围，独立单据不串组', () => {
    const groups = [pair(1, 4, 3), pair(2, 2, 1), pair(3, 2, 3), pair(4, 5)];
    const result = closingRows(order(), groups)!;
    expect(result.map((row) => row.ownLines)).toEqual(['3、4', '1、2', '2、3', '5']);
    expect(result.map((row) => row.together)).toEqual(['1、2、3、4', '1、2、3、4', '1、2、3、4', '5']);
    expect(result.map((row) => row.transferId)).toEqual(groups.map((row) => row.transferId));
    expect(groups[0].lineIds).toEqual([lineIds[3], lineIds[2]]);
    expect(closingRows(order(), [])).toEqual([]);
  });

  it('拒绝旧销售版本、未知状态、错组、重复或缺失原行，过期时不显示部分关联', () => {
    const valid = pair(1, 1);
    const invalid: Partial<SalesClosingTransfer>[] = [
      { orderVersion: 6 }, { allocationId: valid.allocationId }, { transferId: valid.transferId },
      { allocationId: valid.transferId }, { transferId: valid.allocationId }, { transferNumber: '  ' },
      { allocationNumber: '' }, { transferStatus: 'UNKNOWN' as SalesClosingTransfer['transferStatus'] },
      { transferVersion: -1 }, { allocationVersion: 1.2 }, { lineIds: [] }, { lineIds: ['1001'] },
      { lineIds: [lineIds[0], lineIds[0]] }, { transferId: 123 as unknown as string },
    ];
    for (const change of invalid) {
      expect(closingRows(order(), [valid, { ...pair(2, 2), ...change }])).toBeUndefined();
    }
    const stale = order();
    stale.lines![0].lineClosed = 'false';
    expect(closingRows(stale, [valid])).toBeUndefined();
    const duplicate = order();
    duplicate.lines![1].id = lineIds[0];
    expect(closingRows(duplicate, [valid])).toBeUndefined();
  });

  it('原草稿、操作过的草稿、审核、过账和作废对应不同恢复提示', () => {
    const changed = { ...pair(1, 1), transferVersion: 2 };
    const read = (row: SalesClosingTransfer) => closingRows(order(), [row])![0];
    expect(read(pair(1, 1)).handling).toContain('一并作废未处理草稿');
    expect(read(changed).handling).toContain('先作废已处理草稿');
    expect(read({ ...changed, transferStatus: 'APPROVED' }).handling).toContain('先作废已审核调拨');
    expect(read({ ...changed, transferStatus: 'POSTED' }).handling).toContain('先冲销调拨，再作废调拨');
    expect(read({ ...changed, transferStatus: 'VOID' }).handling).toContain('调拨已作废');
  });
});
