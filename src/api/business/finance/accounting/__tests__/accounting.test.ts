import { describe, it, expect } from 'vitest';
import { subjectTree, bookLockReason, linePatch, allowed, sourceIssue, sourcePayload } from '/@/api/business/finance/accounting/accounting-model';
describe('账套和凭证', () => {
  it('允许选择外来凭证和手工草稿的账套，模板生成凭证始终绑定', () => {
    const draft = { id: '10001', version: 0, status: 'DRAFT' };
    expect(bookLockReason('external')).toBe('');
    expect(bookLockReason('update', { ...draft, bookLocked: false })).toBe('');
    expect(bookLockReason('update', { ...draft, externalNo: 'A001', bookLocked: false })).toBe('');
    expect(bookLockReason('update', { ...draft, templateId: '2', bookLocked: false })).toContain('制证模板');
    expect(bookLockReason('generate')).toContain('制证模板');
  });
  it('兼容原服务的锁定标记，隐藏编号时不透露绑定来源', () => {
    const draft = { id: '10001', version: 0, status: 'DRAFT' };
    const hint = '此凭证已绑定账套，不能直接更换。';
    expect(bookLockReason('update', { ...draft, externalNo: 'A001' })).toBe(hint);
    expect(bookLockReason('update', { ...draft, bookLocked: true, externalNo: 'A001' })).toBe(hint);
    expect(bookLockReason('update', { ...draft, bookLocked: true })).toBe(hint);
  });
  it('科目按真实父键排列，同名也不串行', () => {
    const rows = [
      { id: 'C', parentId: 'B', name: '同名', version: 0, number: '03' },
      { id: 'A', name: '同名', version: 0, number: '01' },
      { id: 'B', parentId: 'A', name: '同名', version: 0, number: '02' },
    ];
    expect(subjectTree(rows).map((r) => [r.id, r.depth])).toEqual([
      ['A', 0],
      ['B', 1],
      ['C', 2],
    ]);
  });
  it('按行键提交有权差异，保留金额文本，不回传隐藏科目', () => {
    const previous = [
      { id: '1', subjectId: '9', credit: '1.20', memo: '摘要' },
      { id: '2', debit: '1.20' },
    ];
    expect(
      linePatch(
        [
          { id: '2', debit: '9007199254740993.20' },
          { id: '1', subjectId: '8', credit: '1.20', memo: '' },
        ],
        previous,
        (k) => k !== 'subjectId'
      )
    ).toEqual([
      { id: '2', debit: '9007199254740993.20' },
      { id: '1', memo: '' },
    ]);
  });
  it('原单跨页去重、限同日，单选和合并均只传标识与版本', () => {
    const one = { id: '9007199254740993', version: 0, number: 'A', date: '2026-12-29', amount: '1.20' };
    const two = { ...one, id: '9007199254740994', version: 4, number: 'B' };
    expect(sourceIssue([one], one)).toContain('已经选入');
    expect(sourceIssue([one], { ...two, date: '2026-12-30' })).toContain('同一业务日期');
    expect(sourceIssue(Array(100).fill(one), two)).toContain('100');
    expect(sourceIssue([one], two)).toBe('');
    expect(sourcePayload([one])).toEqual({ sourceId: one.id, sourceVersion: 0 });
    expect(sourcePayload([one, two])).toEqual({
      sources: [
        { id: one.id, version: 0 },
        { id: two.id, version: 4 },
      ],
    });
  });
  it('上传后只能撤回，失败允许重试，作废不能重新审核', () => {
    expect(allowed.UPLOADED).toEqual(['withdraw']);
    expect(allowed.FAILED).toContain('retry');
    expect(allowed.VOID).toBeUndefined();
  });
});
