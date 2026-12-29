import { describe, expect, it } from 'vitest';
import { packingLabels, scanList, type Plan } from '/@/api/business/stock/packing/packing-model';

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
});
