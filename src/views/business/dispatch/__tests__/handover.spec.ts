import { expect, it } from 'vitest';
import type { Dispatch } from '/@/api/business/dispatch/dispatch-model';
import { clearedKeys, confirmedTeam, handoverAccess, handoverPayload, locationOptions, mayRecord } from '/@/constants/business/dispatch/handover';

const offline: Dispatch = { id: '101', status: 'OFFLINE', version: 2 };
const pending: Dispatch = { id: '101', status: 'PENDING', version: 3 };
const chosen = { receiverId: '700', sendTeamId: '9007199254740999', receiveTeamId: '9007199254740998', warehouseId: '101', locationId: '201' };
const allow = () => true;

it('无仓位和无班组的员工交接不推算任何附加值', () => {
  expect(handoverPayload({ receiverId: '700' }, offline, 'handover', allow)).toEqual({});
  expect(handoverPayload({}, pending, 'receive', allow)).toEqual({});
  expect(confirmedTeam({ id: '7' }, { id: '8', name: '一组', production: true, disabled: false }, '7')).toBe(undefined);
});

it('送出保留长主键，接收人为空时不带上一次接收班组', () => {
  const { receiverId, ...expected } = chosen;
  expect(receiverId).toBe('700');
  expect(handoverPayload(chosen, offline, 'handover', allow)).toEqual(expected);
  expect(handoverPayload(expected, offline, 'handover', allow).receiveTeamId).toBe(undefined);
  expect(handoverPayload({ sendTeamId: Number(expected.sendTeamId) }, offline, 'handover', allow)).toEqual({});
});

it('接收人改变清原班组，仓库改变清原库位', () => {
  expect(clearedKeys('receiverId')).toEqual(['receiveTeamId']);
  expect(clearedKeys('warehouseId')).toEqual(['locationId']);
  expect(handoverPayload({ locationId: '201' }, offline, 'handover', allow)).toEqual({});
  expect(handoverPayload(chosen, offline, 'handover', (key) => key !== 'warehouseId').locationId).toBe(undefined);
});

it('只允许首次签收补空仓位，分批或已登记不可重填，其他动作不能夹带', () => {
  expect(handoverPayload(chosen, pending, 'receive', allow)).toEqual({ warehouseId: '101', locationId: '201' });
  expect(handoverPayload(chosen, { ...pending, warehouseId: '100' }, 'receive', allow)).toEqual({});
  expect(handoverPayload(chosen, { ...pending, receivedQuantity: '1' }, 'receive', allow)).toEqual({});
  expect(handoverPayload(chosen, pending, 'reverse', allow)).toEqual({});
  expect(handoverPayload(chosen, pending, 'handover', allow)).toEqual({});
  expect(mayRecord(pending, 'receive', 'receiveTeamId')).toBe(false);
});

it('不显示已停用、跨仓、无名称和无状态的库位', () => {
  const line = { id: '201', warehouseId: '101', enabled: true, code: 'A01', name: '一号位' };
  expect(locationOptions([line, { ...line, warehouseId: '102' }, { ...line, name: '' }, { ...line, enabled: false },
    { ...line, enabled: undefined }], '101')).toEqual([{ value: '201', label: 'A01 · 一号位' }]);
});

it('班组须对应同一员工的当前归属及可用生产状态', () => {
  const person = { id: '1', teamId: '9' };
  const team = { id: '9', name: '一组', production: true, disabled: false };
  expect(confirmedTeam(person, team, '1')).toEqual({ value: '9', label: '一组' });
  expect(confirmedTeam(person, team, '2')).toBe(undefined);
  expect(confirmedTeam(person, { ...team, id: '8' }, '1')).toBe(undefined);
  expect(confirmedTeam(person, { ...team, disabled: true }, '1')).toBe(undefined);
  expect(confirmedTeam(person, { ...team, production: false }, '1')).toBe(undefined);
  expect(confirmedTeam(person, { ...team, disabled: undefined }, '1')).toBe(undefined);
});

it('同组两侧分别授权，隐藏所属员工或班组姓名也隐藏引用', () => {
  const blocked = new Set<string>();
  const access = handoverAccess({ hasPermission: (key) => !blocked.has(key),
    canViewField: (area, key) => !blocked.has(area + '.' + key), canEditField: allow });
  blocked.add('dispatchJob.receiverId');
  expect(access.canSee('sendTeamId')).toBe(true);
  expect(access.canSee('receiveTeamId')).toBe(false);
  blocked.add('personnelTeam.production');
  expect(access.canSee('sendTeamId')).toBe(true);
  expect(access.canFill('sendTeamId')).toBe(false);
  blocked.add('personnelEmployee.teamId');
  expect(access.canSee('sendTeamId')).toBe(false);
  blocked.clear();
  blocked.add('personnel:team:query');
  expect(access.canSee('receiveTeamId')).toBe(false);
  expect(access.canSee('warehouseId')).toBe(true);
});

it('仓位查看和填写分别受仓库、库位来源权控制', () => {
  const blocked = new Set<string>();
  const access = handoverAccess({ hasPermission: (key) => !blocked.has(key),
    canViewField: (area, key) => !blocked.has(area + '.' + key),
    canEditField: (area, key) => !blocked.has(area + '.' + key + '.edit') });
  blocked.add('dispatchJob.warehouseId.edit');
  expect(access.canSee('locationId')).toBe(true);
  expect(access.canFill('locationId')).toBe(false);
  blocked.add('basicLocation.warehouseId');
  expect(access.canSee('locationId')).toBe(false);
  expect(access.canSee('warehouseId')).toBe(true);
  blocked.clear();
  blocked.add('basic:warehouse:query');
  expect(access.canSee('warehouseId')).toBe(false);
  expect(access.canSee('locationId')).toBe(false);
});
