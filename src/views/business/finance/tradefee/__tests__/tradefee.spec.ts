import { describe, expect, it } from 'vitest';
import { available, combinedQuantity, patch, previewAllocation } from '/@/api/business/finance/tradefee/tradefee-model';

describe('进出口发票和费用申请', () => {
  it('合票保留精确数量，仅传单头和授权来源行，禁止回传价格快照和标签', () => {
    const invoiceLines = ['9007199254740996', '9007199254740997'].map((sourceLineId) => ({
      sourceId: '7',
      sourceVersion: 1,
      sourceLineId,
      quantity: '0.123456',
      goods: '示例',
      sourceNumber: '出库',
      price: '5.00',
      unit: '件',
    }));
    const draft = { kind: '出口发票', sourceId: '7', sourceVersion: 1, invoiceLines };
    expect(combinedQuantity(invoiceLines)).toBe('0.246912');
    expect(patch(draft, undefined, () => true)).toEqual({
      kind: '出口发票',
      sourceId: '7',
      sourceVersion: 1,
      sourceLineIds: ['9007199254740996', '9007199254740997'],
    });
    expect(patch(draft, undefined, (key) => key !== 'sourceLineId')).not.toHaveProperty('sourceLineIds');
  });
  it('分摊试算按入库主键顺序分配尾差，长主键和原始录入顺序不变', () => {
    const ids = ['9007199254740997', '9007199254740996', '99'];
    const allocations = ids.map((sourceId) => ({ sourceId, sourceVersion: 1, quantity: '1', goods: '样例', sourceNumber: '入库', volume: '1' }));
    const shares = previewAllocation({ feeAmount: '10.00', allocations });
    expect(ids.map((id) => shares.get(id))).toEqual(['3.33', '3.34', '3.33']);
    expect(allocations.map((row) => row.sourceId)).toEqual(ids);
    expect(previewAllocation({ feeAmount: '-20', allocations }).size).toBe(0);
  });
  it('凭据变更仅传 ID，未变更和无权时省略，清空时显式传空数组', () => {
    const old = { id: '15', version: 2, attachments: [{ id: '9007199254740995', fileName: '报账.png' }] };
    const fresh = { ...old, attachments: [...old.attachments, { id: '9007199254740996', fileName: '运单.jpg' }] };
    expect(patch(old, old, () => true)).toEqual({ id: old.id, version: old.version });
    expect(patch(fresh, old, (key) => key !== 'attachments')).not.toHaveProperty('attachments');
    expect(patch(fresh, old, () => true).attachments).toEqual(['9007199254740995', '9007199254740996']);
    expect(patch({ ...old, attachments: [] }, old, () => true).attachments).toEqual([]);
  });
  it('按方分摊只传入库来源、版本、体积和航次，不回传标签、单批费用或附件', () => {
    const draft = {
      kind: '进口费用',
      allocations: ['51', '52'].map((sourceId) => ({
        sourceId,
        sourceVersion: 1,
        quantity: '10',
        goods: '示例',
        sourceNumber: '入库',
        volume: '1.234567',
      })),
      voyage: 'V-03',
      departurePortId: '21',
      arrivalPortId: '22',
      feeId: '35',
      feeAmount: '10.00',
      attachments: [{ id: '99' }],
    };
    expect(patch(draft, undefined, () => true)).toEqual({
      kind: '进口费用',
      voyage: 'V-03',
      departurePortId: '21',
      arrivalPortId: '22',
      feeId: '35',
      feeAmount: '10.00',
      allocations: ['51', '52'].map((sourceId) => ({ sourceId, sourceVersion: 1, volume: '1.234567' })),
    });
    expect(patch(draft, undefined, (key) => key !== 'volume')).not.toHaveProperty('allocations');
  });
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
