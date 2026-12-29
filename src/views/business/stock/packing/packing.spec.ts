import { describe, expect, it } from 'vitest';
import { bundleEligible, packingLabels, scanList, type Plan } from '/@/api/business/stock/packing/packing-model';

describe('成品装箱与稽查', () => {
  const plan: Plan = {
    id: '100',
    version: 7,
    status: 'DRAFT',
    number: 'PK010',
    boxes: [
      {
        id: '101',
        boxCode: 'BX101',
        quantity: 2,
        pieces: [
          { id: '103', pieceCode: 'UC012', stopped: false, sku: '红色 M' },
          { id: '104', pieceCode: 'UC011', stopped: true },
        ],
      },
    ],
  };
  it('扫描保留前导零和重复输入，交由服务端校验', () => {
    expect(scanList(' 001\r\n002\n\n001')).toEqual(['001', '002', '001']);
  });
  it('箱贴按箱汇总，停用件码不再签发', () => {
    expect(packingLabels(plan, false)).toEqual([{ code: 'BX101', text: 'PK010', detail: '2 件' }]);
    expect(packingLabels(plan, true)).toEqual([{ code: 'UC012', text: 'BX101', detail: '红色 M' }]);
  });
  it('撤销和隐藏条码后不可预览', () => {
    expect(packingLabels({ ...plan, status: 'CANCELLED' }, false)).toEqual([]);
    expect(packingLabels({ ...plan, boxes: [{ id: '101' }] }, true)).toEqual([]);
  });
  it('按勾选的完整计划核对同类、每箱上限、重复行和跨箱解除', () => {
    const first: Plan = { ...plan, kind: 'sale', capacity: 4, quantity: 3 };
    const second = { ...first, id: '200', quantity: 1, capacity: 12 };
    expect(bundleEligible([first, second], 'combine')).toBe(true);
    expect(bundleEligible([first, first], 'combine')).toBe(false);
    expect(bundleEligible([first, { ...second, quantity: 2 }], 'combine')).toBe(false);
    expect(bundleEligible([first, { ...second, kind: 'otherin' }], 'combine')).toBe(false);
    const posted = [first, second].map((item) => ({ ...item, bundleCode: 'BX300', status: 'POSTED' }));
    expect(bundleEligible(posted, 'uncombine')).toBe(true);
    expect(bundleEligible(posted, 'combine')).toBe(false);
    expect(packingLabels(posted[0], false)[0]).toEqual({ code: 'BX300', text: '合箱外箱贴' });
    expect(packingLabels(posted[0], true)).toHaveLength(1);
    posted[1].bundleCode = 'BX301';
    expect(bundleEligible(posted, 'uncombine')).toBe(false);
  });
});
