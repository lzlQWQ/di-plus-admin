import { describe, expect, it } from 'vitest';
import { sections } from '/@/api/business/sample/sample-sections';
import { quoteFill, refreshUsage } from '/@/api/business/sample/sample-drafts';
import { previewAmount, previewCraftCost } from '../quote-actions';

describe('报价方案', () => {
  it('仅报价工序维护单件用量，行金额不能随草稿提交', () => {
    const keys = (kind: 'quote' | 'order') => sections(kind).find((group) => group.key === 'crafts')!.keys;
    expect(keys('quote')).toContain('quantity');
    expect(keys('quote')).not.toContain('lineAmount');
    expect(keys('order')).not.toContain('quantity');
  });

  it('按每件工序用量逐行舍入，空行、缺价和超限不允许替换工费', () => {
    const tiny = { quantity: '0.00000001', price: '0.5' };
    expect(previewCraftCost([{ quantity: '2.5', hours: '7', price: '4' }, tiny, tiny])).toBe('10.00000002');
    expect(previewCraftCost([{ quantity: '1', price: '0' }])).toBe('0');
    expect(previewCraftCost([{ quantity: '9007199254740993', price: '1' }])).toBe('9007199254740993');
    expect(previewCraftCost([])).toBeUndefined();
    expect(previewCraftCost([tiny, { hours: '2', price: '1' }])).toBeUndefined();
    expect(previewCraftCost([{ quantity: '0', price: '1' }])).toBeUndefined();
    expect(previewCraftCost([{ quantity: '1' }])).toBeUndefined();
    expect(previewCraftCost([{ quantity: '500000000000000000', price: '2' }])).toBeUndefined();
  });

  it('同一成本仅在明确设置时追加损耗，按八位小数试算', () => {
    const line = { quantity: '2.5', price: '8' };
    const row = { profitRate: '10', laborCost: '2' };
    expect(previewAmount({ ...row, lines: [line] })).toBe('24.2');
    expect(previewAmount({ ...row, lines: [{ ...line, lossRate: '5' }] })).toBe('25.3');
    expect(previewAmount({ ...row, lines: [{ ...line, lossRate: '101' }] })).toBeUndefined();
    expect(previewAmount({ lines: [{ quantity: '0.00000001', price: '0.5', lossRate: '0' }] })).toBe('0.00000001');
  });

  it('刷新净用量时同步替换损耗，保留原行主键和手工价', () => {
    const row = { materialId: '1', quantity: '3', price: '5', lossRate: '0' };
    const old = { ...row, id: '2', price: '6', lossRate: '10' };
    expect(refreshUsage([old], [row], [row], true)).toEqual([{ ...old, lossRate: '0' }]);
    const source = { styleId: '1', status: 'APPROVED', lines: [{ ...old, materialName: '棉' }] };
    expect(quoteFill({ styleId: '1' }, source, () => true, { headers: [], rows: [1] }).lines?.[0]).toMatchObject({ lossRate: '10' });
    expect(quoteFill({ styleId: '1' }, source, (key) => key !== 'lossRate', { headers: [], rows: [1] })).not.toHaveProperty('lines');
  });

  it('行组各自登记，计算和审签字段不能随整单提交', () => {
    const groups = sections('quote');
    expect(groups.map((group) => group.key)).toEqual(['schemes', 'crafts', 'pictures']);
    expect(new Set(groups.map((group) => group.tableId)).size).toBe(3);
    expect(groups.flatMap((group) => group.keys)).not.toContain('schemePrice');
    expect(groups[0].required).toEqual(['schemeName', 'currency', 'exchangeRate', 'projectQty']);
  });
});
