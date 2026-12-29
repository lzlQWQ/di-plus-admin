import { describe, it, expect } from 'vitest';
import { patch, allowed, writeKeys, visibleValues, type Row } from './performance-model';
const source: Row = {
  id: '912345678912345678',
  version: 3,
  kind: 'TASK',
  status: 'DRAFT',
  classRate: '80',
  adjustRate: '100',
  actualAmount: '200',
  employeeId: '23',
};
describe('绩效与奖励', () => {
  it('核算单仅提交定位和有修改权的变化列', () => {
    expect(
      patch(
        'TASK',
        { ...source, employeeId: '12', actualAmount: '123', classRate: '99', adjustRate: '0', remark: '未授权' },
        source,
        (k) => k !== 'remark'
      )
    ).toEqual({ id: source.id, version: 3, adjustRate: '0' });
  });
  it('新增和修改的字段范围分离', () => {
    expect(writeKeys('BONUS', true)).toContain('period');
    expect(writeKeys('BONUS', false)).not.toContain('period');
    expect(writeKeys('CLOSE', true)).toEqual(['taskId', 'closeReason']);
    expect(writeKeys('TENURE', true)).not.toContain('grade');
    expect(writeKeys('POSITION', true)).not.toContain('nextMoney');
  });
  it('补贴数值零及显式清空保留原意', () => {
    expect(
      patch(
        'BONUS',
        { trainingBonusDays: 0, includeTenure: false, remark: '' },
        { id: '4', version: 0, trainingBonusDays: 1, includeTenure: true, remark: '说明' },
        () => true
      )
    ).toEqual({ id: '4', version: 0, trainingBonusDays: 0, includeTenure: false, remark: null });
  });
  it('关闭只允许恢复，已审不可删，删除后不可再恢复', () => {
    expect(allowed('account', 'approve', 'CLOSED')).toBe(false);
    expect(allowed('account', 'reopen', 'CLOSED')).toBe(true);
    expect(allowed('rule', 'reopen', 'CLOSED')).toBe(false);
    expect(allowed('account', 'remove', 'APPROVED')).toBe(false);
    expect(allowed('account', 'reopen', 'VOID')).toBe(false);
    expect(allowed('account', 'unapprove', 'APPROVED')).toBe(true);
    expect(allowed('account', 'approve')).toBe(false);
  });
  it('空值与数值零显示区分', () => {
    expect(visibleValues('actualAmount', null)).toBe('—');
    expect(visibleValues('actualAmount', '0.00')).toBe('0.00');
    expect(visibleValues('enabled', false)).toBe('否');
  });
});
