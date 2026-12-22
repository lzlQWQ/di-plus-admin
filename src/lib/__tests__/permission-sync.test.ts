import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import localKey from '/@/constants/local-storage-key-const';
import { useUserStore } from '/@/store/modules/system/user';
import { startPermissionSync } from '../permission-sync';
import { captureSession, isCurrentSession, rotateLoginStamp } from '../session-response';

const storage = vi.hoisted(() => new Map<string, string>());
const api = vi.hoisted(() => ({ queryPermissionVersion: vi.fn(), queryInfo: vi.fn() }));
const routes = vi.hoisted(() => ({
  replace: vi.fn(),
  resolve: vi.fn(),
  getRoutes: () => [],
  currentRoute: { value: { path: '/users', name: '4', meta: { id: '4' }, query: { page: '2' }, hash: '#list' } },
}));
vi.mock('/@/api/system/login-api', () => ({ loginApi: api }));
vi.mock('/@/router', () => ({ router: routes, buildRoutes: vi.fn(), clearDynamicRoutes: vi.fn() }));
vi.mock('/@/utils/local-util', () => ({
  localRead: (key: string) => storage.get(key) || '',
  localSave: (key: string, value: string) => storage.set(key, value),
  localRemove: (key: string) => storage.delete(key),
}));
vi.mock('/@/api/support/message-api', () => ({ messageApi: {} }));
vi.mock('/@/api/support/dict-api', () => ({ dictApi: {} }));
vi.mock('/@/store/modules/system/dict', () => ({ useDictStore: () => ({ $reset: vi.fn() }) }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('ant-design-vue', () => ({ Modal: { destroyAll: vi.fn() }, message: { info: vi.fn() } }));

const account = {
  token: 'test-session', id: '42', permissionVersion: 'v1', avatar: '', username: 'test', realName: '', phone: '',
  administratorFlag: false, needUpdatePwdFlag: false, lastLoginIp: '', lastLoginIpRegion: '', lastLoginUserAgent: '',
  lastLoginTime: '', menuList: [], fieldPermissions: [],
};
const updated = { data: { ...account, permissionVersion: 'v2' } };
let stop: () => void;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false }));
  storage.clear();
  setActivePinia(createPinia());
  storage.set(localKey.USER_TOKEN, account.token);
  useUserStore().setUserLoginInfo(account, { newLogin: true, loginStamp: rotateLoginStamp() });
  routes.resolve.mockReturnValue({ name: '4' });
  api.queryPermissionVersion.mockResolvedValue({ data: 'v2' });
  api.queryInfo.mockResolvedValue(updated);
  stop = startPermissionSync();
});

afterEach(() => {
  stop();
  useUserStore().clearLocalSession();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('当前标签页权限热更新', () => {
  it('后台暂停，返回前台立即检查，版本不变时保留页面', async () => {
    api.queryPermissionVersion.mockResolvedValue({ data: 'v1' });
    Object.assign(document, { hidden: true });
    await vi.advanceTimersByTimeAsync(15000);
    expect(api.queryPermissionVersion).not.toHaveBeenCalled();
    Object.assign(document, { hidden: false });
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(api.queryPermissionVersion).toHaveBeenCalledOnce();
    expect(api.queryInfo).not.toHaveBeenCalled();
    expect(routes.replace).not.toHaveBeenCalled();
  });

  it('多个事件只发一轮请求，更新后保留地址并淘汰旧会话的在途响应', async () => {
    const before = captureSession();
    window.dispatchEvent(new Event('focus'));
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(0);
    expect(api.queryPermissionVersion).toHaveBeenCalledOnce();
    expect(api.queryInfo).toHaveBeenCalledOnce();
    expect(routes.replace).toHaveBeenCalledWith({ path: '/users', query: { page: '2' }, hash: '#list', force: true });
    expect(isCurrentSession(before)).toBe(false);
    expect(captureSession()).toMatchObject({ token: before.token, loginStamp: before.loginStamp });
    expect(useUserStore().permissionVersion).toBe('v2');
  });

  it('获取新权限失败时保持旧页面关闭，恢复后移除已撤权的页面', async () => {
    routes.resolve.mockReturnValue({ name: '404' });
    api.queryInfo.mockRejectedValueOnce(new Error('offline'));
    await vi.advanceTimersByTimeAsync(5000);
    expect(useUserStore()).toMatchObject({ permissionsReady: false, permissionRefreshing: true });
    expect(routes.replace).not.toHaveBeenCalled();
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(0);
    expect(routes.replace).toHaveBeenCalledWith('/home');
    expect(useUserStore()).toMatchObject({ permissionVersion: 'v2', permissionRefreshing: false });
  });

  it('切换账号后丢弃前一个账号迟到的权限响应', async () => {
    let finish!: (result: typeof updated) => void;
    api.queryInfo.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    await vi.advanceTimersByTimeAsync(5000);
    const next = { ...account, token: 'other-session', id: '43', permissionVersion: 'other' };
    storage.set(localKey.USER_TOKEN, next.token);
    useUserStore().setUserLoginInfo(next, { newLogin: true, loginStamp: rotateLoginStamp() });
    finish(updated);
    await vi.advanceTimersByTimeAsync(0);
    expect(routes.replace).not.toHaveBeenCalled();
    expect(useUserStore()).toMatchObject({ id: '43', permissionVersion: 'other', permissionRefreshing: false });
  });
});
