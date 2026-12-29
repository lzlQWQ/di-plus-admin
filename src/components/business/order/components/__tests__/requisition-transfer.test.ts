import { describe, expect, it, vi } from 'vitest';
vi.mock('/@/lib/axios', () => ({}));
import { type Line, type Order, workflow, orderImportColumns } from '/@/api/business/order/order-api';
import {
  assignSelection,
  canTransfer,
  transferLine,
  remainingQty,
  validTransfer,
  transferKinds,
  splitPurchaseInput,
  selectionFields,
} from '/@/components/business/order/components/requisition-transfer';

const source: Order = { status: 'APPROVED', orderNo: 'RQ1001', partyId: '6' };
const line: Line = {
  id: '987654321000000000',
  itemId: '10',
  itemCode: 'ML-1',
  itemName: '斜纹布',
  quantity: '100.00000011',
  purchasedQuantity: '99.99999999',
  unitName: '米',
  price: '18.36',
  supplierQty: '50',
  rolls: 5,
  sourceBomId: '203',
  productionNo: 'MO2026',
  sourceOrderId: '78',
  sourceLineIds: ['11', '12'],
  sourceOrderVersion: 0,
  po: '淘宝,海外',
};
const yes = () => true;

describe('申购转采购', () => {
  const order = { ...source, id: '123', version: 0 };
  const first = { ...line, id: '987654321000000000', partyId: '987654321000000002', take: '0.00000011', remaining: '0.00000012' };
  const basis = {
    lineNo: 1, itemId: '10', categoryId: '15', mainName: '面料', firstName: '针织', categoryName: '网纱',
    grade: 'C', state: 'FORMAL', stamp: 'line-1',
  };
  const selection = {
    archiveId: '999999999999999999', name: '甲', code: 'PS1', grade: 'C', limited: true, warning: true,
    confirmed: true, reason: '  已核对产能  ', stamp: 'all',
    lines: [basis, { ...basis, lineNo: 2, itemId: '11', state: 'LIMITED', grade: 'A', stamp: 'line-2' }],
  };
  it('单头按全单复核，拆单按行分开低等级确认、限制选用理由和版本', () => {
    expect(selectionFields(selection, yes)).toEqual({ selectionStamp: 'all', selectionConfirmed: true, selectionReason: '已核对产能' });
    const rows = [{ ...first }, { ...first, id: '3', itemId: '11' }];
    assignSelection(rows, selection, yes);
    const saved = splitPurchaseInput(order, rows);
    expect(saved.lines[0]).toMatchObject({ id: first.id, partyId: selection.archiveId, selectionConfirmed: true, selectionStamp: 'line-1' });
    expect(saved.lines[1]).toMatchObject({ id: '3', partyId: selection.archiveId, selectionReason: '已核对产能', selectionStamp: 'line-2' });
    expect(saved.lines[0]).not.toHaveProperty('selectionReason');
    expect(saved.lines[1]).not.toHaveProperty('selectionConfirmed');
  });
  it('两个来源行选择同一物料仍按源行提交，未授权、空原因和物料替换均不局部修改', () => {
    const rows = [{ ...first }, { ...first, id: '3' }];
    for (const field of ['selectionConfirmed', 'selectionReason']) expect(() => assignSelection(rows, selection, k => k !== field)).toThrow('权限');
    expect(() => assignSelection(rows, { ...selection, reason: '  ' }, yes)).toThrow('原因');
    expect(() => assignSelection(rows, selection, yes)).toThrow('重新选择');
    expect(rows[0].partyId).toBe(first.partyId);
    assignSelection(rows, { ...selection, limited: false, lines: [basis, { ...basis, lineNo: 2 }] }, yes);
    expect(splitPurchaseInput(order, rows).lines.map(r => [r.id, r.selectionStamp])).toEqual([[first.id, 'line-1'], ['3', 'line-1']]);
  });
  it('逐行转采购只传版本、主键、供应商、本次数量和已转快照，不携带敏感字段或旧价', () => {
    const second = { ...first, id: '203', partyId: '8' };
    expect(splitPurchaseInput(order, [first, second])).toEqual({
      id: '123',
      version: 0,
      lines: [
        { id: first.id, partyId: first.partyId, quantity: '0.00000011', purchasedQuantity: '99.99999999' },
        { id: '203', partyId: '8', quantity: '0.00000011', purchasedQuantity: '99.99999999' },
      ],
    });
  });
  it('逐行转采购要求供应商、版本和有效余量，不允许重复行、已结案行或篡改显示余量', () => {
    expect(() => splitPurchaseInput(source, [first])).toThrow();
    expect(() => splitPurchaseInput({ ...order, status: 'CLOSED' }, [first])).toThrow();
    expect(() => splitPurchaseInput(order, [first, { ...first, partyId: '6' }])).toThrow();
    for (const invalid of [{ partyId: undefined }, { purchasedQuantity: undefined }, { take: '1', remaining: '100' }, { requisitionClosed: true }])
      expect(() => splitPurchaseInput(order, [{ ...first, ...invalid }])).toThrow();
  });
  it('现有采购继续走财审，申购允许审核后直接结案，面辅料保持隔离', () => {
    expect(workflow('fabricPurchase').transitions.APPROVED).toContain('finance');
    expect(workflow('fabricRequisition').transitions.APPROVED).toEqual(['finance', 'close', 'reject', 'unapprove']);
    expect(workflow('accessoryRequisition').statusNames.FINANCED).toBe('已财审');
    expect(workflow('accessoryRequisition').transitions.SUBMITTED).toEqual(['approve', 'reject', 'withdraw']);
    expect(splitPurchaseInput({ ...order, status: 'FINANCED' }, [first]).lines[0].partyId).toBe(first.partyId);
    expect(transferKinds('accessoryPurchase').source).toBe('accessoryRequisition');
    expect(transferKinds('fabricRequisition').target).toBe('fabricPurchase');
  });
  it('两类申购导入列与采购付款分开，历史采购模板保留', () => {
    const fields = orderImportColumns('fabricRequisition').map((c) => c.field);
    expect(fields).toEqual(orderImportColumns('accessoryRequisition').map((c) => c.field));
    expect(fields.slice(0, 2)).toEqual(['groupKey', 'requestType']);
    expect(fields).toContain('factoryId');
    expect(fields).toContain('suggestedSupplierId');
    expect(orderImportColumns('fabricPurchase').map((c) => c.field)).not.toContain('suggestedSupplierId');
    expect(fields).toContain('taxRate');
    for (const key of ['covenantId', 'paymentStages', 'supplierAddressId', 'actualTaxRate', 'requisitionLineId']) expect(fields).not.toContain(key);
    expect(orderImportColumns('fabricPurchase').map((c) => c.field)).not.toContain('requestType');
  });
  it('转单操作、来源、目标新增和修改权独立判断', () => {
    const user = { hasPermission: yes, canViewField: yes, canEditField: yes };
    expect(canTransfer('fabricPurchase', user)).toBe(true);
    expect(canTransfer('productionOrder', user)).toBe(false);
    expect(canTransfer('fabricPurchase', { ...user, hasPermission: (k) => k !== 'order:fabricrequisition:transfer' })).toBe(false);
    expect(canTransfer('accessoryPurchase', { ...user, canViewField: (r, k) => r !== 'accessoryRequisitionLine' || k !== 'purchasedQuantity' })).toBe(
      false
    );
    expect(
      canTransfer('accessoryPurchase', { ...user, canEditField: (r, k) => r !== 'accessoryPurchaseLineCreate' || k !== 'requisitionLineId' })
    ).toBe(false);
    expect(canTransfer('fabricPurchase', { ...user, canEditField: (r) => r !== 'fabricPurchase' }, true)).toBe(false);
    expect(canTransfer('fabricPurchase', { ...user, canEditField: (r) => r !== 'fabricPurchase' })).toBe(true);
  });
  it('余量保留全部有效数位，缺少累计量时不将其当成零', () => {
    expect(remainingQty(line)).toBe('0.00000012');
    expect(remainingQty({ quantity: '80' })).toBeUndefined();
    expect(remainingQty({ quantity: '80', purchasedQuantity: '85' })).toBe('0');
    expect(remainingQty({ quantity: '80', purchasedQuantity: '15', requisitionClosed: true })).toBe('0');
    expect(remainingQty({ quantity: '80', purchasedQuantity: '15', requisitionClosed: false })).toBe('65');
    expect(validTransfer('0.00000012', remainingQty(line))).toBe(true);
    for (const q of [null, '0', '-1', '0.00000013']) expect(validTransfer(q, remainingQty(line))).toBe(false);
  });
  it('按真实明细主键和版本转入，不将整单匹数及数量分给部分采购', () => {
    const result = transferLine(source, line, '0.00000011', yes, yes, true);
    expect(result).toMatchObject({
      requisitionLineId: line.id,
      requisitionNo: source.orderNo,
      quantity: '0.00000011',
      sourceBomId: '203',
      sourceOrderVersion: 0,
      sourceLineIds: ['11', '12'],
      price: '18.36',
    });
    for (const key of ['id', 'rolls', 'supplierQty', 'purchasedQuantity']) expect(result).not.toHaveProperty(key);
  });
  it('申购建议供应商不一致、换供应商或采购供应商未定时均不沿用原价和供应商快照', () => {
    const row = { ...line, supplierItemCode: 'A1', unitRate: '0.5' };
    const transfer = (party: string | null, suggestedSupplierId?: string) =>
      transferLine(source, { ...row, suggestedSupplierId }, '0.00000001', yes, yes, true, party);
    expect(transfer('6', '6')).toMatchObject({ supplierItemCode: 'A1', unitRate: '0.5', price: '18.36' });
    for (const selected of [transfer('4'), transfer(null), transfer('6', '4')]) {
      expect(selected).not.toHaveProperty('price');
      expect(selected).not.toHaveProperty('unitRate');
      expect(selected).not.toHaveProperty('supplierItemCode');
      expect(selected.itemId).toBe(line.itemId);
    }
  });
  it('不接受未审核、越量或缺少必要权限的行，币种不同不抄价', () => {
    expect(() => transferLine({ ...source, status: 'CLOSED' }, line, '0.00000001', yes, yes, true)).toThrow();
    expect(() => transferLine(source, line, '3', yes, yes, true)).toThrow();
    expect(() => transferLine(source, line, '0.00000001', yes, (k) => k !== 'unitName', true)).toThrow();
    expect(transferLine(source, line, '0.00000001', yes, yes, false)).not.toHaveProperty('price');
    expect(transferLine(source, line, '0.00000001', (k) => k !== 'price', yes, true)).not.toHaveProperty('price');
  });
});
