import { describe, expect, it } from 'vitest';
import { available, days, inputKeys, minutes, ruleFor, shiftIssue, type Attendance } from '/@/api/business/attendance/record/record-model';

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
  it('三段跨夜班次从起班日计时，不能缺段、重叠或重复扣休息', () => {
    const two = { startMinute: 1200, endMinute: 1380, secondStartMinute: 1440, secondEndMinute: 1560 };
    const three = { ...two, thirdStartMinute: 1560, thirdEndMinute: 1800 };
    expect(shiftIssue({ startMinute: 0, endMinute: 480, breakMinutes: 30 })).toBeUndefined();
    expect(shiftIssue(three)).toBeUndefined();
    expect(shiftIssue({ ...two, breakMinutes: 10 })).toContain('休息');
    expect(shiftIssue({ ...three, secondStartMinute: 1300 })).toContain('重叠');
    expect(shiftIssue({ ...three, secondStartMinute: undefined, secondEndMinute: undefined })).toContain('先填写');
    expect(shiftIssue({ ...three, thirdEndMinute: undefined })).toContain('完整');
    expect(shiftIssue({ ...three, thirdEndMinute: 2641 })).toContain('24');
    expect(shiftIssue({ ...two, tolerance: 120 })).toContain('宽限');
    expect(inputKeys('rule', 'SHIFT')).toContain('thirdEndMinute');
    expect(inputKeys('rule', 'LEAVE')).not.toContain('secondStartMinute');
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
