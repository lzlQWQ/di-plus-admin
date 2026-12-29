import { describe, expect, it } from 'vitest';
import { pages, payload, visible } from '/@/constants/business/personnel/personnel-const';

describe('人员档案', () => {
  it('计算列不提交，撤销任一分项查看后同步隐藏合计', () => {
    const total = pages.employee.fields.find((item) => item.key === 'totalScore')!;
    expect(visible(total, (key) => key !== 'qualityScore')).toBe(false);
    expect(payload('employee', { totalScore: 100, skillScore: 0, grade: '三级' }, {}, (f) => f.key !== 'grade')).toEqual({ skillScore: 0 });
  });
  it('日人力锁定原班组和日期，保留零增员、加时精度及版本', () => {
    const old = { id: '9007199254740993', version: 3, teamId: '7', workDate: '2026-12-23', extraPeople: 2 };
    const next = { ...old, teamId: '8', workDate: '2026-12-24', extraHours: '1.25', extraPeople: 0, personHours: '99' };
    expect(payload('capacity', next, old, () => true)).toEqual({ id: old.id, version: 3, extraPeople: 0, extraHours: '1.25' });
    const total = pages.capacity.fields.find((item) => item.key === 'personHours')!;
    expect(visible(total, (key) => key !== 'hours')).toBe(false);
  });
  it('保留布尔否和显式清空，跳过未授权改动', () => {
    const old = { id: '5', version: 2, remark: '日班', scheduled: true, hours: '9.00' };
    const next = { ...old, remark: '', scheduled: false, hours: '12.00' };
    expect(payload('team', next, old, (field) => field.key !== 'hours')).toEqual({ id: '5', version: 2, scheduled: false, remark: null });
  });
});
