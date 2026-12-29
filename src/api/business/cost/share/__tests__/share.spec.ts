import { describe, it, expect } from 'vitest';
import { allowed, newProject } from '/@/api/business/cost/share/share-model';

describe('成本分摊', () => {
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
