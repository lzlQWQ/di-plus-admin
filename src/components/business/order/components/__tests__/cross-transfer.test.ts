import { describe, expect, it } from 'vitest';
import type { Order } from '/@/api/business/order/order-api';
import { hasSupplyTarget, planOrigin, resolveSelection, selectionIssue, targetAllowed } from '../cross-transfer';

const first = { id: '987654321000000001', itemId: '12', po: 'A', color: '红', sizeName: 'S', quantity: '7' };
const second = { ...first, id: '987654321000000002' };
const order: Order = { id: '9988', orderNo: 'MO-123', version: 0, status: 'APPROVED', lines: [first, second] };
const keys = [first.id, second.id];
const allowed = { hasPermission: () => true, canViewField: () => true, canEditField: () => true };

describe('跨模块转单', () => {
  it('生产行按原始主键选取，完全相同的款色码仍有独立额度', () => {
    expect(resolveSelection(order, order, keys, 'cooperation')).toEqual(order.lines);
    expect(resolveSelection(order, order, [second.id], 'Schedule')).toEqual([second]);
    expect(resolveSelection(order, order, keys, 'Outsource')).toBeUndefined();
    expect(resolveSelection(order, order, [first.id, first.id], 'cooperation')).toBeUndefined();
    expect(resolveSelection(order, { ...order, lines: [first] }, keys, 'cooperation')).toBeUndefined();
  });

  it('报价和样品禁止混款、跨 PO，空 PO 不推测为其他 PO', () => {
    expect(selectionIssue('order', [first, second])).toBe('');
    expect(selectionIssue('order', [first, { ...second, itemId: '13' }])).toBeTruthy();
    expect(selectionIssue('quote', [first, { ...second, po: '' }])).toBeTruthy();
    expect(selectionIssue('cooperation', [first, { ...second, po: 'B' }])).toBe('');
  });

  it('草稿、作废、调整中、版本变化及来源撤权均拒绝带入', () => {
    for (const changes of [
      { status: 'DRAFT' },
      { status: 'CANCELLED' },
      { adjustmentStatus: 'PENDING' },
      { version: 1 },
      { id: '123' },
      { lines: [] },
    ]) {
      expect(resolveSelection(order, { ...order, ...changes }, keys, 'order')).toBeUndefined();
    }
    expect(resolveSelection(order, { ...order, status: 'FINANCED' }, [first.id], 'Receipt')).toEqual([first]);
  });

  it('目标权限、来源字段新增权和独立转单权缺一不可', () => {
    expect(targetAllowed(allowed, 'order')).toBe(true);
    for (const kind of ['FabricDelivery', 'AccessoryDelivery'] as const) {
      expect(targetAllowed(allowed, kind)).toBe(true);
      expect(targetAllowed({...allowed, canViewField: (r, k) => r !== 'partnerSupplier' || k !== 'name'}, kind)).toBe(false);
      expect(targetAllowed({...allowed, canViewField: (_, k) => k !== 'colorCode'}, kind)).toBe(false);
      expect(targetAllowed({...allowed, canEditField: (r, k) => r !== 'supply' + kind + 'Create' || k !== 'batch'},kind)).toBe(false);
      expect(targetAllowed({...allowed,hasPermission: op => op !== 'supply:' + kind.toLowerCase() + ':transfer'},kind)).toBe(false);
      expect(resolveSelection(order, order, keys, kind)).toBeUndefined();
      expect(resolveSelection(order, order, [first.id], kind)).toEqual([first]);
    }
    expect(targetAllowed({ ...allowed, canEditField: (r, k) => r !== 'sampleOrderCreate' || k !== 'styleId' }, 'order')).toBe(false);
    expect(targetAllowed({ ...allowed, hasPermission: (op) => op !== 'cooperation:process:transfer' }, 'cooperation')).toBe(false);
    expect(hasSupplyTarget({ ...allowed, hasPermission: (op) => op !== 'supply:receipt:transfer' }, 'Receipt')).toBe(false);
    expect(hasSupplyTarget({ ...allowed, canViewField: (_, key) => key !== 'demand' }, 'Issue')).toBe(false);
  });

  it('只有收货必须能查仓库并查看编码及名称，送货仍沿用各自来源权限', () => {
    expect(targetAllowed(allowed, 'Receipt')).toBe(true);
    const noQuery = { ...allowed, hasPermission: (op: string) => op !== 'basic:warehouse:query' };
    expect(targetAllowed(noQuery, 'Receipt')).toBe(false);
    expect(targetAllowed(noQuery, 'FabricDelivery')).toBe(true);
    for (const field of ['code', 'name']) {
      const limited = { ...allowed, canViewField: (r: string, k: string) => r !== 'basicWarehouse' || k !== field };
      expect(targetAllowed(limited, 'Receipt')).toBe(false);
      expect(targetAllowed(limited, 'AccessoryDelivery')).toBe(true);
    }
  });

  it('库存与领料绑定单条原始需求，拒绝汇总、多选及丢失生产行的请求', () => {
    const line = { sourceOrderId: '88', sourceOrderVersion: 3, sourceOrderNo: 'MO-01', sourceBomId: '44', sourceLineIds: [first.id], itemId: '12' };
    expect(planOrigin([line], false)).toEqual({ field: 'demand', value: '88/44/' + first.id, keyword: 'MO-01' });
    expect(planOrigin([line], true)).toBeUndefined();
    expect(planOrigin([line, line], false)).toBeUndefined();
    expect(planOrigin([{ ...line, sourceLineIds: keys }], false)).toBeUndefined();
    expect(planOrigin([{ ...line, sourceLineIds: [] }], false)).toBeUndefined();
  });
});
