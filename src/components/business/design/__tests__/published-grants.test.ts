import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { nextTick, watch } from 'vue';
import { advanceSession, bindTabSession, captureSession, unbindTabSession } from '/@/lib/session-response';
import localKey from '/@/constants/local-storage-key-const';
import { useUserStore } from '/@/store/modules/system/user';
import type { FieldPermission } from '/@/types/user';
import { schedulePublishedGrants } from '../published-grants';

const api = vi.hoisted(() => ({
  read: vi.fn(), warning: vi.fn(), storage: new Map<string, string>(),
}));
vi.mock('/@/api/system/login-api', () => ({ loginApi: { queryInfo: api.read } }));
vi.mock('/@/api/support/message-api', () => ({ messageApi: {} }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('ant-design-vue', () => ({ message: { warning: api.warning } }));
vi.mock('/@/utils/local-util', () => ({
  localRead: (key: string) => api.storage.get(key) || '',
  localSave: (key: string, value: string) => api.storage.set(key, value),
  localRemove: (key: string) => api.storage.delete(key),
}));

const color = 'productColor', size = 'productSize';
const grant = (resourceCode: string, fieldCode: string, canEdit = false, canView = true): FieldPermission =>
  ({ resourceCode, fieldCode, canView, canEdit });
const account = { id: '9223372036854775700', token: 'test-session', permissionVersion: 'p-7', administratorFlag: true };
const response = (fieldPermissions: FieldPermission[], overrides: Record<string, unknown> = {}) =>
  ({ data: { ...account, fieldPermissions, ...overrides } });
const queue = (source: typeof color | typeof size, revision = 1) => schedulePublishedGrants(source, revision, captureSession());
const tick = () => vi.advanceTimersByTimeAsync(125);
const next = () => vi.advanceTimersByTimeAsync(2100);
let user: ReturnType<typeof useUserStore>;

beforeEach(() => {
  vi.useFakeTimers();
  setActivePinia(createPinia());
  api.read.mockReset();
  api.warning.mockClear();
  api.storage.set(localKey.USER_TOKEN, account.token);
  api.storage.set(localKey.LOGIN_STAMP, 'tab-stamp');
  bindTabSession(account.token, 'tab-stamp');
  user = useUserStore();
  user.$patch({ ...account, permissionsReady: true, loginStamp: 'tab-stamp', realName: '原值' });
  const fields = [grant(color, 'code', true), grant(color, 'ext_100', true), grant(size, 'ext_200', true)];
  user.fieldPermissions = fields;
  user.fieldPermissionMap = new Map(fields.map(item => [item.resourceCode + ':' + item.fieldCode, item]));
});

afterEach(() => {
  unbindTabSession();
  advanceSession();
  vi.clearAllTimers();
  vi.useRealTimers();
  api.storage.clear();
});

describe('发布后按来源复核动态字段权限', () => {
  it('只同步本来源显式授权，忽略登录信息中的其他档案、静态字段和普通业务权限，保留草稿所依赖的 Map', async () => {
    const old = user.fieldPermissionMap;
    const changed = vi.fn();
    const stop = watch(() => user.fieldPermissionMap, changed);
    const session = captureSession();
    const code = 'ext_9223372036854775789';
    api.read.mockResolvedValue(response([
      grant(color, code), grant(color, code + '_new', true), grant(color, 'ext_101', true, false),
      grant(color, 'code', false, false), grant(size, 'ext_205', true), grant('productColorRelated', 'ext_101'),
    ], { realName: '不能覆盖', menuList: [{ webPerms: 'other' }] }));
    queue(color);
    queue(color);
    await tick();
    await nextTick();
    expect(api.read).toHaveBeenCalledExactlyOnceWith({ sessionSnapshot: session, timeout: 10000, backgroundProbe: true });
    expect(user.fieldPermissionMap).toBe(old);
    expect(changed).not.toHaveBeenCalled();
    expect(user.canViewField(color, code)).toBe(true);
    expect(user.canEditField(color, code)).toBe(false);
    expect(user.canEditField(color, code + '_new')).toBe(true);
    expect(user.canViewField(color, 'ext_101')).toBe(false);
    expect(user.canViewField(color, 'ext_100')).toBe(false);
    expect(user.canEditField(color, 'code')).toBe(true);
    expect(user.canEditField(size, 'ext_200')).toBe(true);
    expect(user.canEditField(size, 'ext_205')).toBe(false);
    expect(user.canViewField('productColorRelated', 'ext_101')).toBe(false);
    expect(user.fieldPermissions).toEqual([...old.values()]);
    expect(user.pointsList).toEqual([]);
    expect(user.realName).toBe('原值');
    expect(captureSession()).toEqual(session);
    stop();
  });

  it('从无动态字段变为可见时重新计算资源，显式空授权清除该来源，其他来源保留', async () => {
    api.read.mockResolvedValueOnce(response([])).mockResolvedValueOnce(response([grant(color, 'ext_999')]));
    queue(color);
    await tick();
    expect(user.dynamicResources.has(color)).toBe(false);
    expect(user.dynamicResources.has(size)).toBe(true);
    queue(color, 2);
    await tick();
    expect(user.dynamicResources.has(color)).toBe(true);
    expect(user.canViewField(color, 'ext_999')).toBe(true);
  });

  it('同代普通账号只收窄原授权，不照搬其他角色或新增填写权，也不为完全无关的来源读取快照', async () => {
    user.administratorFlag = false;
    api.read.mockResolvedValue(response([
      grant(color, 'ext_100'), grant(color, 'ext_101', true), grant(color, 'ext_100_new', true),
    ], { administratorFlag: false }));
    schedulePublishedGrants('productBrand', 1, captureSession());
    await tick();
    expect(api.read).not.toHaveBeenCalled();
    queue(color);
    await tick();
    expect(user.canViewField(color, 'ext_100')).toBe(true);
    expect(user.canEditField(color, 'ext_100')).toBe(false);
    expect(user.canViewField(color, 'ext_101')).toBe(false);
    expect(user.canViewField(color, 'ext_100_new')).toBe(false);
    expect(user.canEditField(size, 'ext_200')).toBe(true);
  });

  it('多来源合成一次，慢请求期间同一来源重复发布时仅核对仍有效的来源并补读一次', async () => {
    const first = Promise.withResolvers<ReturnType<typeof response>>();
    api.read.mockReturnValueOnce(first.promise).mockResolvedValueOnce(response([grant(color, 'ext_105')]));
    queue(color, 4);
    queue(size, 1);
    await tick();
    queue(color, 5);
    queue(color, 4);
    queue(color, 6);
    await tick();
    expect(api.read).toHaveBeenCalledTimes(1);
    first.resolve(response([grant(size, 'ext_203'), grant(color, 'ext_103')]));
    await vi.advanceTimersByTimeAsync(0);
    expect(user.canViewField(size, 'ext_203')).toBe(true);
    expect(user.canViewField(color, 'ext_103')).toBe(false);
    expect(user.canEditField(color, 'ext_100')).toBe(true);
    await tick();
    expect(user.canViewField(color, 'ext_105')).toBe(true);
    expect(user.canViewField(size, 'ext_203')).toBe(true);
    expect(api.read).toHaveBeenCalledTimes(2);
  });

  it.each([{ id: '1' }, { token: 'another' }, { permissionVersion: 'p-8' }, { administratorFlag: false }])(
    '响应身份或代次不一致时拒绝采用、不重试 %j', async (override) => {
      api.read.mockResolvedValue(response([grant(color, 'ext_123')], override));
      queue(color);
      await tick();
      await next();
      expect(user.canViewField(color, 'ext_123')).toBe(false);
      expect(user.canEditField(color, 'ext_100')).toBe(true);
      expect(api.read).toHaveBeenCalledTimes(1);
      expect(api.warning).not.toHaveBeenCalled();
    });

  it.each(['generation', 'stamp', 'version', 'user', 'permissions', 'map'])(
    '发出请求后 %s 变动时，即使原响应身份正确也不能修改当前状态', async kind => {
      const first = Promise.withResolvers<ReturnType<typeof response>>();
      api.read.mockReturnValueOnce(first.promise);
      queue(color);
      await tick();
      if (kind === 'generation') advanceSession();
      if (kind === 'stamp') api.storage.set(localKey.LOGIN_STAMP, 'new-tab');
      if (kind === 'version') user.permissionVersion = 'p-8';
      if (kind === 'user') user.id = '111';
      if (kind === 'permissions') user.permissionRefreshing = true;
      if (kind === 'map') user.fieldPermissionMap = new Map(user.fieldPermissionMap);
      first.resolve(response([grant(color, 'ext_123')]));
      await next();
      expect(user.canViewField(color, 'ext_123')).toBe(false);
      expect(user.canEditField(color, 'ext_100')).toBe(true);
      expect(api.read).toHaveBeenCalledTimes(1);
    });

  it('网络失败后只补读一次并采用恢复后的最新授权', async () => {
    api.read.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(response([grant(color, 'ext_103')]));
    queue(color);
    await tick();
    expect(user.canEditField(color, 'ext_100')).toBe(true);
    await next();
    expect(api.read).toHaveBeenCalledTimes(2);
    expect(user.canViewField(color, 'ext_103')).toBe(true);
    expect(api.warning).not.toHaveBeenCalled();
  });

  it('无效快照不会局部写入或无限重试', async () => {
    api.read.mockResolvedValue(response([], { fieldPermissions: [grant(color, 'ext_123'), { resourceCode: color, fieldCode: 'ext_124', canView: 'false' }] }));
    queue(color);
    await tick();
    await next();
    await next();
    expect(api.read).toHaveBeenCalledTimes(2);
    expect(api.warning).toHaveBeenCalledTimes(1);
    expect(user.canViewField(color, 'ext_123')).toBe(false);
    expect(user.canEditField(color, 'ext_100')).toBe(true);
  });
});
