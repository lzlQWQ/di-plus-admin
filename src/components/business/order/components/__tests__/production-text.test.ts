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
  it('解析订单页首、重复表头、千分位、英文颜色和客户总数', () => {
    const header = 'Colorway | English Colour | S | M | Total Units';
    const text = ['PO Number: 00071', 'PLM Product #: KH1', header, '藏蓝 | Navy Blue | 1,200 | 3 | 1,203',
      header, '白 | White | 0 | 5 | 5', 'Grand Total: 1,208'].join('\n');
    const result = applyProductionText(text, false, context, []);
    expect(result.total).toBe(1208);
    expect(result.output.map((v) => v.colorNameEn)).toEqual(['Navy Blue', 'Navy Blue', 'White']);
    expect(result.output[0]).toMatchObject({ po: '00071', color: '藏蓝', sizeName: 'S', quantity: '1200' });
    expect(result.output[0].customerColor).toBeUndefined();
    expect(() => parseProductionText(text.replace('1,208', '1,209'))).toThrow('总计');
    expect(() => parseProductionText(text.replace('1,200', '1,20'))).toThrow('正整数');
    expect(() => parseProductionText('PO: B02\n' + single)).toThrow('页首');
    expect(() => applyProductionText(text, false, { ...context, write: (k) => k !== 'colorNameEn' }, [])).toThrow('英文颜色新增权限');
  });
  it('同组不同英文色不得错配，旧格式更新保留已有英文色和行动态值', () => {
    const text = 'PO|款号|颜色|英文颜色|尺码|数量\nA01|KH1|蓝|Navy|S|3';
    const prior = applyProductionText(text, false, context, []);
    const ctx = { ...context, lines: prior.output };
    expect(() => applyProductionText(text.replace('Navy', 'Black'), true, ctx, [])).toThrow('英文颜色不一致');
    expect(() => applyProductionText(text + '\nA01|KH1|蓝|Black|M|2', false, context, [])).toThrow('英文颜色不一致');
    Object.assign(prior.output[0], { rowExtensions: { x: ['01'] } });
    expect(applyProductionText(single, true, ctx, []).output[0]).toMatchObject({ colorNameEn: 'Navy', quantity: '7', rowExtensions: { x: ['01'] } });
    expect(prior.output[0].quantity).toBe('3');
  });
  it('按授权预演生产、包装与分段说明，已审核或有冲突时不修改任何草稿', () => {
    const text = '说明10：复核\n说明1：对条\n包装要求：平装\n' + matrix;
    const draft = { productionRemark: '' };
    const result = applyProductionText(text, false, context, [], { draft, write: () => true });
    expect(result.notes).toEqual({ productionRemark: '说明1：对条\n说明10：复核', packingRemark: '平装' });
    expect(draft.productionRemark).toBe('');
    expect(() => applyProductionText(text, false, context, [], { draft, write: () => false })).toThrow('未授权');
    expect(() => applyProductionText(text, true, context, [], { draft: { packingRemark: '挂装' }, write: () => true })).toThrow('不能覆盖');
    expect(context.lines[0].quantity).toBeUndefined();
  });
  it('单空格明细需列数精确，末码留空不丢其他数量', () => {
    expect(parseProductionText('PO STYLE COLOR SIZE QTY\n002 KH1 Blue L 4')[0]).toMatchObject({ po: '002', quantity: '4' });
    expect(parseProductionText('PO\tSTYLE\tCOLOR\tS\tM\n01\tKH1\tBlue\t8\t')).toHaveLength(1);
    expect(() => parseProductionText('PO STYLE COLOR SIZE QTY\n002 KH1 Navy Blue L 4')).toThrow('列数');
  });
});
