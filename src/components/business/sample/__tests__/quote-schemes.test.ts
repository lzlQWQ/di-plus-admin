import { describe, expect, it } from 'vitest';
import { sections } from '/@/api/business/sample/sample-sections';
import { quoteFill, refreshUsage } from '/@/api/business/sample/sample-drafts';
import { previewAmount } from '../quote-actions';

describe('报价方案', () => {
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
    expect(quoteFill({ styleId: '1' }, source, () => true).lines?.[0]).toMatchObject({ lossRate: '10' });
    expect(quoteFill({ styleId: '1' }, source, (key) => key !== 'lossRate')).not.toHaveProperty('lines');
  });

  it('行组各自登记，计算和审签字段不能随整单提交', () => {
    const groups = sections('quote');
    expect(groups.map((group) => group.key)).toEqual(['schemes', 'crafts', 'pictures']);
    expect(new Set(groups.map((group) => group.tableId)).size).toBe(3);
    expect(groups.flatMap((group) => group.keys)).not.toContain('schemePrice');
    expect(groups[0].required).toEqual(['schemeName', 'currency', 'exchangeRate', 'projectQty']);
  });
});
