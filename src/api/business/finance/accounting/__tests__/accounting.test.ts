import { describe, it, expect } from 'vitest';
import { subjectTree, linePatch, allowed } from '/@/api/business/finance/accounting/accounting-model';
describe('账套和凭证', () => {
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
  it('上传后只能撤回，失败允许重试，作废不能重新审核', () => {
    expect(allowed.UPLOADED).toEqual(['withdraw']);
    expect(allowed.FAILED).toContain('retry');
    expect(allowed.VOID).toBeUndefined();
  });
});
