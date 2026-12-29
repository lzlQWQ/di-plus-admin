import { describe, it, expect } from 'vitest';
import { allowed, newProject, withAllocations } from '/@/api/business/cost/share/share-model';

describe('成本分摊', () => {
  it('只按同一项目与制单合并累计值，原金额、动态列与独立项目保持不变', () => {
    const row = { id: '9007199254740993', mpsId: '3', allocated: '1.00', rowExtensions: { note: ['保留'] } };
    const independent = { id: '4', project: '独立项目' };
    const result = withAllocations(
      [row, independent],
      [
        { id: '4', mpsId: '3', cumulativeAllocated: '7.00' },
        { id: row.id, mpsId: '3', allocated: '2.00', cumulativeAllocated: '9007199254740993.01' },
      ]
    );
    expect(result[0]).toMatchObject({ ...row, cumulativeAllocated: '9007199254740993.01' });
    expect(result[1]).toBe(independent);
    expect(row).not.toHaveProperty('cumulativeAllocated');
    expect(withAllocations([row], [{ id: row.id, mpsId: '9', cumulativeAllocated: '2.00' }])[0]).toBe(row);
  });
  it('已过账仅能冲销，终态或缺少状态不可再写', () => {
    expect(allowed('POSTED')).toEqual(['reverse']);
    expect(allowed('APPROVED')).toEqual(['revoke', 'post']);
    expect(allowed('DRAFT')).not.toContain('post');
    for (const status of ['REVERSED', 'CANCELLED', undefined]) expect(allowed(status)).toEqual([]);
  });
  it('引用制单时保持字符串主键且不携带手填成本或隐藏报价', () => {
    expect(newProject({ id: '8', mpsId: '9007199254740995', quantity: '2', cost: '100', quote: '55', project: 'demo' }, true, false)).toEqual({
      mpsId: '9007199254740995',
    });
  });
  it('独立项目去掉来源键并保留高精度金额', () => {
    expect(newProject({ mpsId: '9', project: '试制 ', cost: '9007199254740995.1234', quantity: '1', quote: '0' }, false, true)).toEqual({
      project: '试制',
      cost: '9007199254740995.1234',
      quantity: '1',
      quote: '0',
    });
  });
});
