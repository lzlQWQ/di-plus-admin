import { describe, it, expect } from 'vitest';
import { batchRows, patch, allowed, writeKeys, visibleValues, type Row } from './performance-model';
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
  it('只在额外奖励新增且有权时传期次', () => {
    const row = { period: '2026-12', bonusTerm: 2 };
    expect(patch('BONUS', row, undefined, () => true)).toEqual(row);
    expect(patch('BONUS', row, undefined, (key) => key !== 'bonusTerm')).toEqual({ period: '2026-12' });
    expect(patch('BONUS', row, source, () => true)).toEqual({ id: source.id, version: source.version });
    expect(patch('TASK', row, undefined, () => true)).toEqual({});
  });
  it('批量登记逐人写入同一月份和期次，不丢失高精度金额', () => {
    const body = { period: '2026-12', bonusTerm: 2, performanceBonus: '12345678901234.56', employeeId: '2' };
    expect(batchRows(body, ['2', source.id], [])).toEqual([body, { ...body, employeeId: source.id }]);
  });
  it('批量生成沿用每个任务的原始主键和版本', () => {
    const body = { employeeId: '12', taskId: '1', taskVersion: 1 };
    expect(batchRows(body, ['12'], [source, { id: '3', version: 0 }])).toEqual([
      { employeeId: '12', taskId: source.id, taskVersion: source.version },
      { employeeId: '12', taskId: '3', taskVersion: 0 },
    ]);
  });
  it('空值与数值零显示区分', () => {
    expect(visibleValues('actualAmount', null)).toBe('—');
    expect(visibleValues('actualAmount', '0.00')).toBe('0');
    expect(visibleValues('enabled', false)).toBe('否');
  });
  it('只对金额、比例与工时去尾零，保留高精度与编号文本', () => {
    expect(visibleValues('actualAmount', '1234567890123456.10')).toBe('1234567890123456.1');
    expect(visibleValues('actualAmount', '-100.10')).toBe('-100.1');
    expect(visibleValues('waterElec', '2.20')).toBe('2.2');
    expect(visibleValues('adjustRate', '80.0050')).toBe('80.005');
    expect(visibleValues('hours', '1.1E-7')).toBe('0.00000011');
    expect(visibleValues('number', '001.00')).toBe('001.00');
  });
});
