import { describe, expect, it } from 'vitest';
import { activePacking, bundleEligible, packingLabels, packingSourceIssue, scanList, type Plan } from '/@/api/business/stock/packing/packing-model';

describe('成品装箱与稽查', () => {
  it('选择来源时复核版本、可见规格、同单位和精确的整件数量', () => {
    const selected = { id: '9007199254740998', version: 0, status: 'DRAFT' };
    const line = { skuId: '9007199254740999', quantity: '2500.0000000000', unit: '件' };
    const doc = { ...selected, lines: [line, line] };
    expect(packingSourceIssue(selected, doc)).toBe('');
    expect(packingSourceIssue(selected, { ...doc, version: 1 })).toContain('已变化');
    expect(packingSourceIssue(selected, { ...doc, status: 'POSTED' })).toContain('已变化');
    expect(packingSourceIssue(selected, { ...doc, lines: [] })).toContain('明细');
    expect(packingSourceIssue(selected, { ...doc, lines: [line, { ...line, skuId: undefined }] })).toContain('第 2 行');
    expect(packingSourceIssue(selected, { ...doc, lines: [line, { ...line, unit: '箱' }] })).toContain('单位相同');
    expect(packingSourceIssue(selected, { ...doc, lines: [{ ...line, quantity: '2.0000000001' }] })).toContain('正整数');
    expect(packingSourceIssue(selected, { ...doc, lines: [...doc.lines, line] })).toContain('5000');
  });

  it('已占用来源需同类同键同号，挂起仍有效，撤销后不再占用', () => {
    const doc = { id: '9007199254740998', version: 1, number: 'XS-18' };
    const active: Plan = { id: '9007199254740999', version: 2, kind: 'sale', documentId: doc.id, documentNumber: doc.number, status: 'HELD' };
    const others: Plan[] = [
      { ...active, status: 'CANCELLED' }, { ...active, status: undefined }, { ...active, kind: 'selfin' },
      { ...active, documentId: undefined }, { ...active, documentId: active.id }, { ...active, documentNumber: 'XS-180' },
    ];
    expect(activePacking(others, 'sale', doc)).toBeUndefined();
    expect(activePacking([...others, active], 'sale', doc)).toBe(active);
    expect(activePacking([active], 'sale', { ...doc, number: undefined })).toBeUndefined();
    for (const status of ['DRAFT', 'POSTED']) {
      expect(activePacking([{ ...active, status }], 'sale', doc)?.status).toBe(status);
    }
  });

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
