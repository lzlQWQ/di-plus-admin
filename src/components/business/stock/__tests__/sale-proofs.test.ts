import { describe, expect, it } from 'vitest';
import { SALE_PROOF_LIMIT, proofChanges, proofDisplay, proofSummary, sameProofs, selectedProofs, storedProofs } from '../sale-proofs';

const old = {
  receiptImage: '9007199254740997',
  receiptPreview: '/demo-inert/a.png',
};
const group = {
  ...old,
  receiptImages: [old.receiptImage, '9007199254740993'],
  receiptPreviews: { '9007199254740993': '/demo-inert/b.png', [old.receiptImage]: old.receiptPreview },
};

describe('销售出库有序凭图', () => {
  it('旧首图以真实键回显，空单和无权详情不反推出原键', () => {
    expect(storedProofs({})).toEqual([]);
    expect(storedProofs(old)).toEqual([old.receiptImage]);
    expect(proofDisplay(group, false, '凭图')).toEqual([]);
    expect(proofDisplay(old, true, '凭图').map((file) => file.fileUrl)).toEqual([old.receiptPreview]);
    expect(proofDisplay(group, true, '凭图').map((file) => file.fileUrl)).toEqual([old.receiptPreview, '/demo-inert/b.png']);
    expect(proofDisplay({ ...group, receiptPreviews: {} }, true, '凭图')[1].fileUrl).toBeUndefined();
    expect(proofDisplay({ ...old, receiptPreview: 'javascript:invalid' }, true, '凭图')[0].fileUrl).toBeUndefined();
  });
  it('禁止残缺首图、重复主键、无上传结果和非规范长整型', () => {
    expect(storedProofs({ ...group, receiptImage: '55' })).toBeUndefined();
    expect(storedProofs({ ...group, receiptImages: [] })).toBeUndefined();
    expect(storedProofs({ receiptImages: ['8'] })).toBeUndefined();
    expect(selectedProofs([{}, { id: '88' }])).toBeUndefined();
    expect(selectedProofs([{ id: '88' }, { id: '88' }])).toBeUndefined();
    for (const id of ['0', '01', ' 5', '-1', '7.5', '9223372036854775808', '/demo-inert/a.png']) {
      expect(selectedProofs([{ id }])).toBeUndefined();
    }
    expect(selectedProofs([{ id: '9223372036854775807' }])).toEqual(['9223372036854775807']);
  });
  it('默认上限十张，授权后只传完整有序键，清空与省略分开', () => {
    const ten = Array.from({ length: SALE_PROOF_LIMIT }, (_, i) => ({ id: String(i + 1) }));
    expect(SALE_PROOF_LIMIT).toBe(10);
    expect(selectedProofs(ten)).toEqual(ten.map((file) => file.id));
    expect(selectedProofs([...ten, { id: '11' }])).toBeUndefined();
    expect(proofChanges(group, old, false)).toEqual({});
    expect(proofChanges(group, old, true)).toEqual({ receiptImages: group.receiptImages });
    expect(proofChanges({ ...group, receiptImages: [...group.receiptImages] }, group, true)).toEqual({});
    expect(proofChanges({}, group, true)).toEqual({ receiptImages: [] });
    expect(proofChanges({}, undefined, true)).toEqual({});
    expect(proofChanges({ ...group, receiptImage: '1' }, group, true)).toBeUndefined();
    const reversed = [...group.receiptImages].reverse();
    expect(sameProofs(reversed, group.receiptImages)).toBe(false);
    expect(proofChanges({ receiptImage: reversed[0], receiptImages: reversed }, group, true)).toEqual({ receiptImages: reversed });
  });
  it('变化摘要去除图片主键、预览地址和附图数量', () => {
    expect(proofSummary({ ...group, remark: '原备注' }, old, false)).toEqual({ remark: '原备注' });
    expect(proofSummary(group, old, true)).toEqual({ receiptImage: '已更换' });
    expect(proofSummary(group, group, true)).toEqual({ receiptImage: '已附图' });
    expect(proofSummary({}, group, true)).toEqual({ receiptImage: '已移除' });
  });
});
