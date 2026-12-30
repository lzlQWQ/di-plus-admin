import { describe, expect, it } from 'vitest';
import { quoteFill, sampleVariants, wageFill } from './sample-drafts';

describe('从来源带入样衣草稿', () => {
  const detail = { id: '22', employeeId: '11', employeeName: '缝制员', nodeName: '车缝', quantity: '3', price: '900' };
  const progress = { number: 'P-10', sourceId: '10', sourceName: 'S-10', status: 'APPROVED' };
  const quoteLine = {
    id: '24',
    materialId: '12',
    materialName: '棉',
    quantity: '6',
    spec: '160cm',
    price: '2',
    lineAmount: '12',
    rowExtensions: { note: ['x'] },
  };
  const material = { headers: [], rows: [1] };
  const quote = { status: 'APPROVED', styleId: '4', profitRate: '8', laborCost: '55', otherCost: '10', lines: [quoteLine] };
  it('按当前款号有效颜色尺码带入，重复组合只打样一件', () => {
    const row = { color: '蓝', size: 'M' };
    expect(sampleVariants([row, row, { ...row, size: 'L' }], [{ id: '蓝', label: '蓝' }], [{ id: 'M', label: 'M' }])).toEqual([
      { ...row, quantity: '1' },
    ]);
  });
  it('计件来源不继承单价，不混合不同员工，不重复', () => {
    const filled = wageFill({ lines: [{}] }, progress, 'progress', [detail]);
    expect(filled?.employeeId).toBe('11');
    expect(filled?.lines[0]).toMatchObject({ workName: '车缝', workLineId: '22', quantity: '3' });
    expect(filled?.lines[0]).not.toHaveProperty('price');
    expect(wageFill(filled!, progress, 'progress', [detail])).toBeUndefined();
    expect(wageFill({}, progress, 'capacity', [detail, { ...detail, id: '23', employeeId: '33' }])).toBeUndefined();
    expect(wageFill({ employeeId: '33' }, progress, 'progress', [detail])).toBeUndefined();
    expect(wageFill({}, { ...progress, status: 'DRAFT' }, 'progress', [detail])).toBeUndefined();
  });
  it('同款报价保护已有零值，过滤无权字段和来源行键', () => {
    const patch = quoteFill({ styleId: '4', laborCost: '0', lines: [{}] }, quote, (k) => k !== 'otherCost', { headers: ['profitRate'], rows: [1] });
    expect(patch).toEqual({ profitRate: '8', lines: [{ materialId: '12', materialName: '棉', quantity: '6', spec: '160cm', price: '2' }] });
    expect(quoteFill({ styleId: '8' }, quote, () => true, material)).toEqual({});
    expect(quoteFill({ styleId: '4' }, { ...quote, status: 'DRAFT' }, () => true, material)).toEqual({});
  });
  it('已有用料按唯一规格补空，不覆盖单价或复制来源主键', () => {
    const target = { styleId: '4', lines: [{ id: '5', materialId: '12', spec: '160cm', price: '0' }] };
    expect(quoteFill(target, quote, () => true, material).lines).toEqual([{ ...target.lines[0], quantity: '6' }]);
    expect(quoteFill(target, { ...quote, lines: [quoteLine, quoteLine] }, () => true, material)).not.toHaveProperty('lines');
    expect(quoteFill(target, quote, (k) => k !== 'quantity', material)).not.toHaveProperty('lines');
  });
  it('规格不可见不推测匹配，只读规格不复制带规格的行', () => {
    const target = { styleId: '4', lines: [{ materialId: '12' }] };
    const hidden = { ...quote, lines: [{ ...quoteLine, spec: undefined }] };
    expect(quoteFill(target, hidden, () => true, material, (key) => key !== 'spec')).not.toHaveProperty('lines');
    expect(quoteFill({ styleId: '4' }, quote, (key) => key !== 'spec', material, () => true)).not.toHaveProperty('lines');
    expect(quoteFill(target, hidden, (key) => key !== 'spec', material, () => true).lines).toEqual([{ materialId: '12', quantity: '6', price: '2' }]);
  });
});
