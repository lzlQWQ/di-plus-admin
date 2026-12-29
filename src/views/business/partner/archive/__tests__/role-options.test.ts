import { effectScope, reactive, ref } from 'vue';
import { expect, it, vi } from 'vitest';
import { useArchiveRoleOptions } from '/@/views/business/partner/archive/role-options';

const queryAll = vi.hoisted(() => vi.fn());
const user = reactive({ loginStamp: 'A', permissionVersion: 0, fieldPermissionMap: {} });
vi.mock('/@/api/system/role-api', () => ({ roleApi: { queryAll } }));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/lib/session-response', () => ({
  captureSession: () => user.loginStamp,
  isCurrentSession: (login: string) => login === user.loginStamp,
  isStaleSessionError: () => false,
}));

it('空角色不预取，同次展开合并请求，切换账号、撤权与关闭立即清理', async () => {
  const scope = effectScope();
  const open = ref(true);
  const allowed = ref(true);
  const { loadRoles, roleOptions, rolesLoading } = scope.run(() => useArchiveRoleOptions(open, () => allowed.value))!;
  const row = { id: '9007199254740999', roleName: '跟单员' };
  queryAll.mockResolvedValue({ data: [row] });
  await loadRoles(false);
  expect(queryAll).not.toHaveBeenCalled();
  await Promise.all([loadRoles(true), loadRoles(true)]);
  await loadRoles(true);
  expect(queryAll).toHaveBeenCalledTimes(1);
  expect(roleOptions.value).toEqual([{ value: row.id, label: row.roleName }]);
  user.permissionVersion++;
  expect(roleOptions.value).toEqual([]);
  const previous = loadRoles(true);
  expect(rolesLoading.value).toBe(true);
  user.loginStamp = 'B';
  await previous;
  expect(roleOptions.value).toEqual([]);
  expect(rolesLoading.value).toBe(false);
  await loadRoles(true);
  allowed.value = false;
  expect(roleOptions.value).toEqual([]);
  await loadRoles(true);
  expect(queryAll).toHaveBeenCalledTimes(3);
  allowed.value = true;
  await loadRoles(true);
  open.value = false;
  expect(roleOptions.value).toEqual([]);
  scope.stop();
});
