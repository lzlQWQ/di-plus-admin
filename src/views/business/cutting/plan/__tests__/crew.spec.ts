import { expect, it } from 'vitest';
import type { CuttingPlan } from '/@/api/business/cutting/plan/plan-model';
import {
  blockedDuty, complete, crewChanges, crewText, currentCrew, duties, dutyFor, hasAssignments, matchesCrew, previousNames, validMembers,
} from '/@/constants/business/cutting/plan/crew';
import { access } from '/@/constants/business/cutting/plan/plan-const';

const allow = () => true;
const row: CuttingPlan = {
  id: '9007199254740997', version: 3, status: 'DRAFT',
  cutEmployeeIds: ['31', '9007199254740999'], cutEmployeeNames: ['甲', '乙'],
  loosenEmployeeIds: [], loosenEmployeeNames: [],
};
const role = duties[2];

it('四岗字段和显示名分别按原岗位授权', () => {
  expect(duties.map((entry) => entry.label)).toEqual(['松布责任人', '拉布责任人', '裁剪责任人', '绑菲责任人']);
  expect(dutyFor('cutEmployeeNames')).toBe(role);
  expect(dutyFor('bindEmployeeIds')).toBe(duties[3]);
  expect(dutyFor('employeeId')).toBe(undefined);
});

it('只接收有序十进制字符串主键，禁止同岗重复、数值及溢出', () => {
  expect(validMembers(['9007199254740999', '9223372036854775807'])).toBe(true);
  for (const value of [['01'], ['-2'], ['9223372036854775808'], ['1', '1'], [1], '5', [' 5']]) {
    expect(validMembers(value)).toBe(false);
  }
});

it('空岗、部分不可见和有序多人采用不同回显', () => {
  expect(complete(row, duties[0])).toBe(true);
  expect(complete(row, duties[1])).toBe(false);
  expect(crewText(row, 'cutEmployeeNames')).toBe('甲、乙');
  expect(previousNames(row, role)).toEqual({ '31': '甲', '9007199254740999': '乙' });
  expect(complete({ ...row, cutEmployeeNames: ['甲'] }, role)).toBe(false);
  expect(crewText({ ...row, cutEmployeeIds: undefined }, role.key)).toBe('—');
  expect(previousNames({ ...row, cutEmployeeNames: ['甲', ' '] }, role)).toEqual({});
});

it('修改顺序或清空一岗时不回传原始姓名和其他岗', () => {
  const values = currentCrew(row, allow);
  expect(crewChanges(values, row, allow)).toEqual({});
  values.cutEmployeeIds?.reverse();
  expect(crewChanges(values, row, allow)).toEqual({ cutEmployeeIds: ['9007199254740999', '31'] });
  expect(row.cutEmployeeIds).toEqual(['31', '9007199254740999']);
  expect(crewChanges({ cutEmployeeIds: [] }, row, allow)).toEqual({ cutEmployeeIds: [] });
  expect(crewChanges({ spreadEmployeeIds: [] }, undefined, allow)).toEqual({});
  expect(crewChanges({ bindEmployeeIds: ['7'], cutEmployeeIds: ['7'] }, undefined, allow))
    .toEqual({ bindEmployeeIds: ['7'], cutEmployeeIds: ['7'] });
});

it('不可见旧岗及权限撤回后的暂存值不能覆盖或静默丢弃', () => {
  expect(crewChanges({ spreadEmployeeIds: [] }, row, allow)).toEqual({});
  expect(blockedDuty({ spreadEmployeeIds: [] }, row, allow)).toBe(duties[1]);
  expect(blockedDuty({ cutEmployeeIds: ['32'] }, row, () => false)).toBe(role);
  expect(blockedDuty({ cutEmployeeIds: ['32', '32'] }, row, allow)).toBe(role);
  expect(blockedDuty(currentCrew(row, allow), row, () => false)).toBe(undefined);
  expect(currentCrew(row, (key) => key !== role.key)).toEqual({ loosenEmployeeIds: [] });
});

it('新增、编辑、原档姓名、裁剪日和人员查询分别控制', () => {
  const blocked = new Set<string>();
  const controls = access({
    permissionsReady: true, hasPermission: (key: string) => !blocked.has(key),
    canViewField: (area: string, key: string) => !blocked.has(area + '.' + key),
    canEditField: (area: string, key: string) => !blocked.has(area + '.' + key + ':edit'),
  });
  blocked.add('cuttingPlanCreate.cutEmployeeIds:edit');
  expect(controls.write(role.key, true)).toBe(false);
  expect(controls.write(role.key, false)).toBe(true);
  blocked.add('cuttingPlan.cutDate');
  expect(controls.view(role.names)).toBe(true);
  expect(controls.write(role.key, false)).toBe(false);
  blocked.add('personnelEmployee.name');
  expect(controls.view(role.names)).toBe(false);
  blocked.clear();
  blocked.add('personnel:employee:query');
  expect(controls.view('bindEmployeeNames')).toBe(false);
  expect(controls.view('cutDate')).toBe(true);
  expect(controls.act('unapprove')).toBe(true);
});

it('逐单回读核对主键、版本和顺序，人员隐藏及跨单都不能冒充成功', () => {
  const expected = { cutEmployeeIds: ['31', '9007199254740999'] };
  expect(hasAssignments({})).toBe(false);
  expect(hasAssignments({ cutEmployeeIds: [] })).toBe(true);
  expect(matchesCrew(row, row.id, expected, 2)).toBe(true);
  expect(matchesCrew(row, row.id, expected, 1)).toBe(false);
  expect(matchesCrew(row, '31', expected)).toBe(false);
  expect(matchesCrew({ ...row, status: 'VOID' }, row.id, expected)).toBe(false);
  expect(matchesCrew({ ...row, cutEmployeeNames: undefined }, row.id, expected)).toBe(false);
  expect(matchesCrew(row, row.id, { cutEmployeeIds: [...expected.cutEmployeeIds].reverse() })).toBe(false);
  expect(matchesCrew(row, row.id, { loosenEmployeeIds: [] })).toBe(true);
});
