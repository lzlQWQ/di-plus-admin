import { describe, expect, it } from 'vitest';
import { available, days, inputKeys, minutes, ruleFor, type Attendance } from '/@/api/business/attendance/record/record-model';

describe('考勤录入及反向操作', () => {
  it('周一从低位起算，跨夜结束时间可辨认', () => {
    expect(days(31)).toEqual(['周一', '周二', '周三', '周四', '周五']);
    expect(days(64)).toEqual(['周日']);
    expect(minutes(0)).toBe('00:00');
    expect(minutes(1510)).toBe('次日 01:10');
  });
  it('补卡不提交保险或排班数据', () => {
    expect(inputKeys('record', 'CORRECTION')).toEqual(['kind', 'employeeId', 'day', 'startMinute', 'endMinute', 'remark']);
    expect(ruleFor('SCHEDULE')).toBe('SHIFT');
    expect(ruleFor('ADJUST')).toBe('SHIFT');
    expect(ruleFor('LEAVE')).toBe('LEAVE');
    expect(inputKeys('rule', 'LEAVE')).not.toContain('startMinute');
  });
  it('审核、撤审、恢复受前态限制', () => {
    const row: Attendance = { id: '9007199254740999', version: 1, kind: 'OUTSIDE', status: 'APPROVED' };
    expect(available('approval', row)).toBe(false);
    expect(available('reversal', row)).toBe(true);
    expect(available('restoration', row)).toBe(true);
    expect(available('restoration', { ...row, kind: 'CLOCK' })).toBe(false);
    expect(available('cancellation', { ...row, status: 'PENDING' })).toBe(true);
  });
});
