import { describe, expect, it, vi } from 'vitest';
import { calendarCells, changes, validMonth, access, typeName, remarkIssue } from '../calendar';
import { workdayApi } from '/@/api/business/workday/workday-api';
import constants from '/@/constants';
import type { Workday } from '/@/api/business/workday/workday-model';
import { getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';

vi.mock('/@/lib/axios', () => ({ getDownload: vi.fn(), getRequest: vi.fn(), postRequest: vi.fn(), putRequest: vi.fn() }));

const one: Workday = { day: '2027-01-01', id: '999999999999999991', version: 0, remark: '保留', kind: 'WORK' };
const two: Workday = { day: '2027-01-02', id: '999999999999999992', version: 2, kind: 'REST' };
describe('月历定位', () => {
  it('注册了四种日类型和对应日志业务类型', () => {
    expect(Object.values(constants.WORKDAY_KIND_ENUM).map(({ value }) => value)).toEqual(['WORK', 'REST', 'HOLIDAY', 'EXTRA']);
    expect(constants.DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM.WORKDAY.value).toBe(723);
  });
  it.each(['999-12', '2026-00', '2026-13', '2026-1', '10000-01', '2027-11-01'])('拒绝非法月份 %s', (month) => expect(validMonth(month)).toBe(false));
  it.each([
    ['2021-02', 28, 0, 28],
    ['2024-02', 29, 3, 35],
    ['2026-03', 31, 6, 42],
    ['2027-01', 31, 4, 35],
  ] as const)('按周一开头且两端只留空位 %s', (month, count, offset, length) => {
    const cells = calendarCells(month, []);
    expect(cells).toHaveLength(length);
    expect(cells.filter(Boolean)).toHaveLength(count);
    expect(cells[offset]?.day).toBe(month + '-01');
    expect(cells[offset + count - 1]?.n).toBe(count);
  });
  it('筛选后日期不紧缩，带入原始记录，不推测未授权性质', () => {
    const cells = calendarCells('2027-01', [two]);
    expect(cells[4]?.row).toBeUndefined();
    expect(cells[5]?.row).toBe(two);
    expect(typeName(two)).toBe('休息');
    expect(typeName({ ...one, kind: undefined })).toBe('—');
    expect(typeName({ day: one.day })).toBe('未生成');
  });
});
describe('授权与批量变更', () => {
  it('必填与正则逐日核验，只改类型不重验历史备注，批量禁止清空已填项', () => {
    const rules = {
      hidden: [],
      formHidden: [],
      buttons: [],
      order: [],
      requiredFields: ['remark'],
      valueRules: { remark: { kind: 'TEXT' as const, pattern: 'OK.*', serverValidate: false } },
    };
    const items = [one, two];
    const check = (value?: string) =>
      remarkIssue(
        rules,
        items,
        changes(items, { kind: 'HOLIDAY', remark: value }, () => true)
      );
    expect(check()).toBeUndefined();
    expect(check('')).toContain('不能清空');
    expect(check('周一')).toContain('格式');
    expect(check('OK')).toBeUndefined();
    expect(
      remarkIssue(
        rules,
        [two],
        changes([two], { remark: '' }, () => true)
      )
    ).toBeUndefined();
  });
  const denied = new Set<string>();
  const rights = access({
    permissionsReady: true,
    hasPermission: (key: string) => !denied.has(key),
    canViewField: (module: string, key: string) => !denied.has(module + '.' + key),
    canEditField: (module: string, key: string) => !denied.has('write.' + module + '.' + key),
  } as Parameters<typeof access>[0]);
  it.each(['basic:workday:query', 'workday.day', 'workday.kind', 'write.workdayCreate.day', 'write.workdayCreate.kind', 'basic:workday:generate'])(
    '缺少 %s 就不能生成',
    (key) => {
      denied.clear();
      denied.add(key);
      expect(rights.generate()).toBe(false);
      expect(rights.estimate()).toBe(key.startsWith('write.') || key.endsWith('generate'));
      denied.clear();
    }
  );
  it('修改权与新增分离，ID 不丢精度，版本零不丢失', () => {
    denied.add('write.workday.remark');
    expect(rights.generate()).toBe(true);
    expect(changes([one, two], { kind: 'REST', remark: '修改' }, rights.edit)).toEqual([{ id: one.id, version: 0, kind: 'REST' }]);
    denied.clear();
    expect(changes([one, two], { kind: 'REST' }, rights.edit)).toEqual([{ id: one.id, version: 0, kind: 'REST' }]);
    expect(changes([one, two], { remark: '' }, rights.edit)).toEqual([{ id: one.id, version: 0, remark: '' }]);
    denied.add('basic:workday:update');
    expect(changes([one], { kind: 'REST' }, rights.edit)).toEqual([]);
    denied.clear();
  });
  it('仅单日期支持动态值变更，未生成的混选行拒绝整批', () => {
    expect(changes([one], {}, rights.edit, { ext_a: [] })).toEqual([{ id: one.id, version: 0, extensions: { ext_a: [] } }]);
    expect(changes([one, two], {}, rights.edit, { ext_a: ['test'] })).toEqual([]);
    expect(changes([one, { day: '2027-01-03' }], { kind: 'EXTRA' }, rights.edit)).toEqual([]);
    expect(changes([one, { ...two, version: undefined }], { kind: 'EXTRA' }, rights.edit)).toEqual([]);
  });
  it('新建、试算、筛选与导出使用独立接口和当前条件', () => {
    const filters = { yearMonth: '2027-01', extensionFilter: '{"ext_note":["值"]}' };
    const data = { yearMonth: filters.yearMonth, weekdays: [1, 3, 5], extensions: { ext_note: ['值'] } };
    const days = changes([one, two], { kind: 'HOLIDAY' }, rights.edit);
    void workdayApi.month(filters);
    void workdayApi.generate(data);
    void workdayApi.update(days);
    void workdayApi.estimate(one.day, 2);
    void workdayApi.exportExcel({ ...filters, days: one.day + ',' + two.day });
    expect(getRequest).toHaveBeenCalledWith('/admin/workday', filters);
    expect(postRequest).toHaveBeenCalledWith('/admin/workday/generations', data);
    expect(putRequest).toHaveBeenCalledWith('/admin/workday', { days }, undefined);
    expect(getRequest).toHaveBeenCalledWith('/admin/workday/estimates', { startDate: one.day, days: 2 });
    expect(getDownload).toHaveBeenCalledWith('/admin/workday/exports', { ...filters, days: '2027-01-01,2027-01-02' });
  });
});
