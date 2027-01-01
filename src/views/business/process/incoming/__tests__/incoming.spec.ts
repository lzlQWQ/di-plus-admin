import { describe, expect, it } from 'vitest';
import { access, changes, display } from '../rules';
import type { ProcessIncoming } from '/@/api/business/process/incoming/incoming-model';

const user = {
  permissionsReady: true,
  hasPermission: (key: string) => key.startsWith('process:incoming:'),
  canViewField: () => true,
  canEditField: (resource: string, key: string) => resource !== 'processIncomingCreate' || key !== 'remark',
};
const old: ProcessIncoming = { id: '9007199254740997', version: 0, code: 'LA', name: '压线', enabled: false, remark: '原说明' };

describe('来料加工工序档案', () => {
  it('同时核对查询、新增和编码及名称填写权限', () => {
    expect(access(user).add()).toBe(true);
    for (const missing of ['query', 'add']) {
      expect(access({ ...user, hasPermission: (key) => key !== 'process:incoming:' + missing }).add()).toBe(false);
    }
    for (const key of ['code', 'name']) {
      expect(access({ ...user, canViewField: (_, field) => field !== key }).add()).toBe(false);
      expect(access({ ...user, canEditField: (res, field) => res !== 'processIncomingCreate' || field !== key }).add()).toBe(false);
    }
    expect(access({ ...user, permissionsReady: false }).add()).toBe(false);
  });
  it('只提交可写业务字段，省略只读、扩展值及启停', () => {
    const { write } = access(user);
    expect(changes({ ...old, code: ' LA ', name: ' 压线 ', extensions: { ext_test: ['敏感资料'] } }, undefined, (key) => write(key)))
      .toEqual({ code: 'LA', name: '压线' });
    expect(changes({ ...old, remark: ' ' }, old, (key) => write(key, old))).toEqual({ remark: '' });
    expect(changes({ ...old, name: '改名', remark: ' 改说明 ' }, old, (key) => key !== 'name')).toEqual({ remark: '改说明' });
    expect(changes({ ...old }, old, (key) => write(key, old))).toEqual({});
  });
  it('每个操作独立授权，缺失主键或带无效版本不得写入', () => {
    for (const op of ['delete', 'update', 'availability'] as const) {
      expect(access(user).permitted(op, old)).toBe(true);
      expect(access(user).permitted(op, { ...old, id: '' })).toBe(false);
      expect(access(user).permitted(op, { ...old, version: -1 })).toBe(false);
      expect(access(user).permitted(op, { ...old, version: NaN })).toBe(false);
      expect(access({ ...user, hasPermission: (key) => key !== 'process:incoming:' + op }).permitted(op, old)).toBe(false);
    }
    expect(access({ ...user, canViewField: (_, key) => key !== 'enabled' }).permitted('availability', old)).toBe(false);
    expect(access(user).permitted('availability', { ...old, enabled: undefined })).toBe(false);
  });
  it('隐藏启用状态或创建人时不猜测值', () => {
    expect(display(old, 'enabled')).toBe('停用');
    expect(display({ enabled: true }, 'enabled')).toBe('启用');
    expect(display({}, 'enabled')).toBe('—');
    expect(display(old, 'createBy')).toBe('—');
    expect(display({ updateByName: '制单专员' }, 'updateBy')).toBe('制单专员');
  });
});
