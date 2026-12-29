import { describe, expect, it } from 'vitest';
import { available, patch } from '/@/api/business/finance/tradefee/tradefee-model';

describe('进出口发票和费用申请', () => {
  it('质检任务选源需要新增授权，未选时仍可独立申请', () => {
    const task = { kind: '费用申请', sourceId: '34', sourceVersion: 1 };
    expect(patch(task, undefined, () => true)).toEqual(task);
    expect(patch(task, undefined, (k) => k !== 'sourceId')).toEqual({ kind: '费用申请' });
    expect(patch({ kind: '费用申请' }, undefined, () => true)).toEqual({ kind: '费用申请' });
  });
  it('退回重提与进口财审区分审批层级', () => {
    expect(available({ kind: '费用申请', status: '已退回' })).toEqual(['submit', 'void']);
    expect(available({ kind: '进口费用', status: '已审核' })).toEqual(['finance', 'unapprove', 'reject']);
    expect(available({ kind: '费用申请', status: '已提交' })).not.toContain('approve');
  });
  it('核价后才可提交，已转费用不再重复转单', () => {
    expect(available({ kind: '出口发票', status: '草稿', verified: false })).not.toContain('submit');
    expect(available({ kind: '出口发票', status: '草稿', verified: true })).toContain('submit');
    expect(available({ kind: '出口发票', status: '已审核', feeId: '23', expenseId: '45' })).not.toContain('convert');
  });
  it('新增只提交允许填写的字段及来源键，保留长主键', () => {
    const draft = { kind: '出口发票', sourceId: '9007199254740995', sourceLineId: '9007199254740997', sourceVersion: 3 };
    expect(patch({ ...draft, price: '1.2345', declarePrice: '1', goods: '示例' }, undefined, (key) => key !== 'declarePrice')).toEqual(draft);
  });
  it('编辑不重传来源、无权及原值字段', () => {
    const old = { id: '11', version: 1, kind: '进口费用', feeAmount: '22', remark: '原事由', sourceId: '12' };
    expect(patch({ ...old, sourceId: '13', remark: '  ', feeAmount: '50' }, old, (key) => key !== 'feeAmount')).toEqual({
      id: '11',
      version: 1,
      remark: '',
    });
  });
});
