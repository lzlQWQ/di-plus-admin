import { describe, expect, it } from 'vitest';
import { available, columns, patch } from '/@/api/business/project/project-model';

describe('研发项目', () => {
  it('按入口限制动作并禁止转单重放', () => {
    expect(available('design', 'TRANSFERRED')).toEqual(['finish', 'reverse']);
    expect(available('bid', 'TRANSFERRED')).toEqual(['confirm', 'reverse']);
    expect(available('bid', 'ARCHIVED')).toEqual(['unarchive']);
    expect(available('design', 'ARCHIVED')).toEqual([]);
    expect(available('design', undefined)).toEqual([]);
    expect(available('bid', 'CANCELLED')).toEqual([]);
  });
  it('按实际授权与原行提交，保留字符串主键、零值和主动清空', () => {
    const id = '9223372036854775806';
    const old = { id, price: '1', quantity: 5, lineRemark: '旧', itemName: '原款' };
    const row = { ...old, price: '0', quantity: 7, lineRemark: undefined, targetId: '9' };
    expect(patch(row, old, columns('bid'), key => key !== 'quantity')).toEqual({ id, price: '0', lineRemark: null });
    expect(patch(row, old, columns('design'), () => false)).toEqual({ id });
    expect(patch(row, undefined, columns('design'), () => true)).toEqual({ quantity: 7, itemName: '原款' });
  });
});
