import { describe, expect, it } from 'vitest';
import { allocationTree, available, awardPayload, bidResult, columns, contractLines, patch } from '/@/api/business/project/project-model';

describe('研发项目', () => {
  it('按原主键分组同名设计师，允许切换系列和人员两个视角', () => {
    const rows = [
      { id: '1', designerId: '9223372036854775806', designerIdLabel: '林晓', series: '春夏' },
      { id: '2', designerId: '9223372036854775805', designerIdLabel: '林晓', series: '春夏' },
      { id: '3', designerId: '9223372036854775805', designerIdLabel: '林晓', series: '秋冬' },
      { id: '4' },
    ];
    const groups = allocationTree(rows, false);
    expect(groups[0].rows).toHaveLength(2);
    expect(groups[0].children).toHaveLength(2);
    expect(groups[2].title).toBe('未分配（1）');
    const designers = allocationTree(rows, true);
    expect(designers[1].children).toHaveLength(2);
    expect(designers[1].rows[1]).toBe(rows[2]);
    expect(designers[1].title).not.toContain('9223372');
  });
  it('立项特批只在投标待审阶段出现', () => {
    expect(available('bid', 'PENDING')).toContain('special');
    expect(available('bid', 'APPROVED')).not.toContain('special');
    expect(available('design', 'PENDING')).not.toContain('special');
  });
  it('合同只登记已确认的中标行，归档后不能补办结算', () => {
    const win = { id: '9223372036854775806', passed: true };
    const lines = [win, { id: '2', passed: false }, { id: '3' }];
    expect(contractLines({ passed: true, lines })).toEqual([win]);
    expect(contractLines({ passed: false, lines })).toEqual([]);
    expect(available('bid', 'AWARDED')).toEqual(['contract', 'deposit', 'reverseDeposit', 'archive', 'revoke']);
    expect(available('bid', 'ARCHIVED')).toEqual(['unarchive']);
    expect(available('design', 'AWARDED')).toEqual([]);
  });
  it('不遗漏未中标的行，也不回传项目金额或名称', () => {
    const first = { id: '9223372036854775806', passed: false, opinion: ' 报价偏高 ', bidPrice: '12' };
    const last = { id: '2', passed: true, itemName: '夏季款' };
    expect(awardPayload([first, { id: '2' }])).toBeUndefined();
    expect(awardPayload([{ passed: true }])).toBeUndefined();
    expect(awardPayload([first, last])).toEqual([
      { id: first.id, passed: false, opinion: '报价偏高' },
      { id: last.id, passed: true },
    ]);
    const project = { id: '1', version: 6, passed: true };
    expect(bidResult({ ...project, lines: [first, last] })).toBe('部分中标');
    expect(bidResult({ ...project, lines: [last] })).toBe('全部中标');
    expect(bidResult({ ...project, passed: false })).toBe('未中标');
    expect(bidResult(project)).toBe('有中标标段');
  });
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
    expect(patch(row, old, columns('bid'), (key) => key !== 'quantity')).toEqual({ id, price: '0', lineRemark: null });
    expect(patch(row, old, columns('design'), () => false)).toEqual({ id });
    expect(patch(row, undefined, columns('design'), () => true)).toEqual({ quantity: 7, itemName: '原款' });
  });
});
