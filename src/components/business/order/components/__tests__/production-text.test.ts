import { describe, expect, it } from 'vitest';
import { parseProductionText, applyProductionText } from '../production-text';
import type { EditContext } from '../po-grid';

const matrix = 'PO Number | Style | Color | S | M | L | Total\nA01 | KH1 | 蓝 | 2 | 4 | 2 | 8';
const single = 'PO #^PLM Product #^Colour^Size^Qty\nA01^KH1^蓝^S^7';
const context: EditContext = {
  canAdd: true,
  lines: [{ itemCode: 'KH1', itemId: '1' }],
  duplicate: (l) => ({ ...l }),
  write: () => true,
};
describe('本地 PDF 文字配码', () => {
  it('识别 PO、英文款号与矩阵列，核对合计并保留款号主键', () => {
    const result = applyProductionText(matrix, false, context, []);
    expect(result.output.map((l) => l.quantity)).toEqual(['2', '4', '2']);
    expect(result.total).toBe(8);
    expect(result.output[0]).toMatchObject({ itemId: '1', color: '蓝', po: 'A01', sizeName: 'S' });
    expect(context.lines[0].quantity).toBeUndefined();
  });
  it('更新须明确允许，按码更新且保留行号和其他尺码', () => {
    const original = applyProductionText(matrix, false, context, []);
    original.output[0].id = '99';
    const ctx = { ...context, lines: original.output };
    expect(() => applyProductionText(single, false, ctx, [])).toThrow('已有配码');
    const next = applyProductionText(single, true, ctx, []);
    expect(next.output[0]).toMatchObject({ id: '99', quantity: '7' });
    expect(next.output[1]).toBe(original.output[1]);
    expect(original.output[0].quantity).toEqual('2');
  });
  it('拒绝跨款、重复码、非法合计、扫描二进制及无权字段', () => {
    expect(() => parseProductionText(single + '\nA01^KH1^蓝^S^8')).toThrow('重复');
    expect(() => parseProductionText(matrix.replace(' | 8', ' | 7'))).toThrow('合计');
    expect(() => parseProductionText('%PDF-1.7')).toThrow();
    expect(() => applyProductionText(single.replace('KH1', 'KH2'), true, context, [])).toThrow('唯一款号');
    expect(() => applyProductionText(single, true, { ...context, write: (k) => k !== 'po' }, [])).toThrow('权限');
  });
});
