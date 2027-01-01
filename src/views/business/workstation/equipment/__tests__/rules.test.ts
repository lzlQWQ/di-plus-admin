import { expect, it } from 'vitest';
import type { Equipment } from '/@/api/business/workstation/equipment/equipment-model';
import { access, changes, parentOf } from '../rules';

const group: Equipment = { id: '9007199254740995', version: 4, status: 'ENABLED', name: '平缝', code: 'EQ01' };

it('同名设备组不替代主键和版本，子级不能当成设备组', () => {
  expect(parentOf(group, group)).toEqual({ id: group.id, version: 4, status: 'ENABLED', name: '平缝' });
  expect(parentOf(group, { ...group, id: '500' })).toBe(undefined);
  expect(parentOf(group, { ...group, parentId: '2' })).toBe(undefined);
  expect(parentOf(group, { ...group, version: 5 })).toBe(undefined);
});

it('停用设备组不得新建机台，修改权不包含启停，新增无需强制手填编码', () => {
  const rules = access({
    permissionsReady: true,
    hasPermission: (key) => key !== 'workstation:equipment:status',
    canViewField: () => true,
    canEditField: (_resource, key) => key !== 'code',
  });
  expect(rules.add()).toBe(true);
  expect(rules.add({ id: '2', version: 1, status: 'DISABLED', name: '停用' })).toBe(false);
  expect(rules.write('status', group)).toBe(false);
  expect(rules.write('status')).toBe(true);
  expect(rules.write('parentId', group)).toBe(false);
});

it('机台新增绑定实际设备组及原版本，修改不夹带无权列与父级', () => {
  expect(changes({ status: 'ENABLED', name: ' 一号机台 ' }, undefined, () => true, parentOf(group, group)))
    .toEqual({ status: 'ENABLED', name: '一号机台', parentId: group.id, parentVersion: group.version });
  expect(changes({ ...group, status: 'DISABLED', code: '不能回传', parentId: '3', stationNo: 'A01' }, group,
    (key) => key !== 'status' && key !== 'code')).toEqual({ stationNo: 'A01' });
});
