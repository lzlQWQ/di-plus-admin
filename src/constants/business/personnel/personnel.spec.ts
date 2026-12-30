import { describe, expect, it } from 'vitest';
import {
  appendSkill,
  capacityDays,
  capacityHours,
  matchingDays,
  pages,
  payload,
  radarScores,
  skillTree,
  visible,
} from '/@/constants/business/personnel/personnel-const';
import type { Visible } from '/@/components/business/design/page-design';

describe('人员档案', () => {
  const saved = { id: '10', version: 2, people: 8, hours: '8.00', extraPeople: 2, extraHours: '0.75', personHours: '87.50' };
  it('按当日实际排班人数拆分正加班，保留精确小数和零加班，单独修改备注不触发试算', () => {
    expect(capacityHours({ ...saved, remark: '早班' }, () => true, saved)).toEqual({
      regularPersonHours: '80',
      overtimePersonHours: '7.5',
      personHours: '87.5',
      preview: false,
      exceedsDay: false,
    });
    expect(capacityHours({ people: 3, hours: '0.10', extraHours: '0.20' }, () => true, {})).toMatchObject({
      regularPersonHours: '0.3',
      overtimePersonHours: '0.6',
      personHours: '0.9',
      preview: true,
    });
    const cleared = { ...saved, extraPeople: null, extraHours: null };
    expect(capacityHours(cleared, () => true, saved)).toMatchObject({ regularPersonHours: '64', overtimePersonHours: '0', personHours: '64' });
    expect(payload('capacity', cleared, saved, () => true)).toEqual({ id: saved.id, version: 2, extraPeople: null, extraHours: null });
    expect(capacityHours({ ...saved, people: 0, extraPeople: 0 }, () => true, saved)?.personHours).toBe('0');
  });
  it('总时长独立于人数，24 小时合法，超限提示，清空基础数据不显示旧合计', () => {
    const day = { ...saved, people: 0, extraPeople: 0, hours: '23.25' };
    expect(capacityHours(day, () => true, saved)?.exceedsDay).toBe(false);
    expect(capacityHours({ ...day, hours: '23.26' }, () => true, saved)?.exceedsDay).toBe(true);
    expect(capacityHours({ ...saved, people: null }, () => true, saved)).toBeUndefined();
    expect(capacityHours({ ...saved, hours: '' }, () => true, saved)).toBeUndefined();
  });
  it.each(['people', 'hours', 'extraPeople', 'extraHours', 'personHours'])('撤销 %s 的查看权或缺少返回值时，不还原人时', (denied) => {
    const view = (key: string) => key !== denied;
    const total = pages.capacity.fields.find((field) => field.key === 'personHours')!;
    expect(visible(total, view)).toBe(false);
    expect(capacityHours(saved, view)).toBeUndefined();
    expect(capacityHours({ ...saved, hours: '9' }, view, saved)).toBeUndefined();
    expect(capacityHours({ ...saved, [denied]: undefined }, () => true)).toBeUndefined();
  });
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

  it('连续日期只随有权新建的工作日发送，不能借用编辑改期', () => {
    const values = { workDate: '2028-02-28', endDate: '2028-03-01' };
    expect(capacityDays(values.workDate, values.endDate)).toBe(3);
    expect(capacityDays(values.workDate)).toBe(1);
    expect(capacityDays(values.endDate, values.workDate)).toBeLessThan(1);
    expect(matchingDays(values.workDate, 7, [2, 7])).toBe(2);
    expect(matchingDays(values.workDate, 3, [7])).toBe(0);
    expect(matchingDays(values.workDate, 3, [2, 2])).toBe(1);
    expect(matchingDays(values.workDate, 32, [1])).toBe(0);
    expect(payload('capacity', { ...values, weekdays: [2] }, {}, () => true)).toEqual({ ...values, weekdays: [2] });
    expect(payload('capacity', values, {}, () => true)).toEqual(values);
    expect(payload('capacity', values, {}, (field) => field.key !== 'workDate')).toEqual({});
    expect(payload('capacity', values, { id: '72', version: 2 }, () => true)).toEqual({ id: '72', version: 2 });
  });

  it('分层技能合并同级路径，忽略错误路径，不改旧文本或重复技能', () => {
    const nodes = skillTree(['平车/上领', '平车/装袋', '平车/装袋', '手工/装袋', '平车//折边', '错误、名称']);
    expect(nodes.map((node) => node.title)).toEqual(['平车', '手工']);
    expect(nodes[0].selectable).toBe(false);
    expect(nodes[0].children?.map((node) => node.value)).toEqual(['平车/上领', '平车/装袋']);
    expect(nodes[1].children?.[0].value).toBe('手工/装袋');
    expect(appendSkill('历史技能', '平车/上领')).toBe('历史技能、平车/上领');
    expect(appendSkill('历史技能、平车/上领', '平车/上领')).toBe('历史技能、平车/上领');
  });

  it('雷达保留零分，只收录已授权的百分制扩展评分，撤权或三项未齐不展示', () => {
    const draft = { qualityScore: 90, speedScore: 80, skillScore: 0 };
    const field = { code: 'rate', name: '工艺评分', kind: 'NUMBER', anchor: 'record', active: true, searchable: false, inList: false } as const;
    const extra: Visible[] = [{ field, options: [], edit: false, create: false }];
    expect(radarScores(draft, () => true, extra, { rate: ['96.5'] }).map((item) => item.score)).toEqual([90, 80, 0, 96.5]);
    expect(radarScores(draft, () => true, extra, { rate: ['101'] })).toHaveLength(3);
    expect(radarScores(draft, () => true, [], { rate: ['50'] })).toHaveLength(3);
    expect(radarScores(draft, (key) => key !== 'qualityScore', extra, {})).toEqual([]);
    expect(radarScores({ ...draft, skillScore: undefined }, () => true, extra, {})).toEqual([]);
  });
});
