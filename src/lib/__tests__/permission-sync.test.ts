import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import localKey from '/@/constants/local-storage-key-const';
import { useUserStore } from '/@/store/modules/system/user';
import { startPermissionSync } from '../permission-sync';
import { captureSession, isCurrentSession, rotateLoginStamp } from '../session-response';

const veil = vi.hoisted(() => ({ cover: vi.fn(), release: vi.fn(), update: vi.fn() }));
vi.mock('../permission-return', () => ({ createPermissionReturn: () => veil }));
const storage = vi.hoisted(() => new Map<string, string>());
const clearView = vi.hoisted(() => ({ dialogs: vi.fn(), dictionary: vi.fn() }));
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
vi.mock('/@/store/modules/system/dict', () => ({ useDictStore: () => ({ $reset: clearView.dictionary }) }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('ant-design-vue', () => ({ Modal: { destroyAll: clearView.dialogs }, message: { info: vi.fn() } }));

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
  routes.currentRoute.value.path = '/users';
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
  it('本页退出或切换登录身份时同步关闭独立弹窗并移除原账号字典', () => {
    const user = useUserStore();
    user.setUserLoginInfo(account);
    expect(clearView.dialogs).not.toHaveBeenCalled();
    expect(clearView.dictionary).not.toHaveBeenCalled();
    user.setUserLoginInfo({ ...account, id: '43', token: 'another-session' }, { newLogin: true });
    expect(clearView.dialogs).toHaveBeenCalledOnce();
    expect(clearView.dictionary).toHaveBeenCalledOnce();
    user.clearLocalSession();
    expect(clearView.dialogs).toHaveBeenCalledTimes(2);
    expect(clearView.dictionary).toHaveBeenCalledTimes(2);
    stop();
    user.clearLocalSession();
    expect(clearView.dialogs).toHaveBeenCalledTimes(2);
    expect(clearView.dictionary).toHaveBeenCalledTimes(2);
  });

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
    expect(clearView.dialogs).not.toHaveBeenCalled();
    expect(clearView.dictionary).not.toHaveBeenCalled();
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
    expect(clearView.dialogs).toHaveBeenCalledOnce();
    expect(clearView.dictionary).toHaveBeenCalledOnce();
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

// 纯单元用例，分离浏览器原生 visibility 事件和权限换代时序。
function changeVisibility(hidden: boolean) {
  Object.assign(document, { hidden });
  document.dispatchEvent(new Event('visibilitychange'));
}

function later<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

describe('标签页返回时的权限遮蔽', () => {
  it('单纯失焦不遮蔽，真正隐藏立即遮蔽，版本未变不重建页面', async () => {
    const pending = later<{ data: string }>();
    const session = captureSession();
    api.queryPermissionVersion.mockReturnValueOnce(pending.promise);
    window.dispatchEvent(new Event('blur'));
    expect(veil.cover).not.toHaveBeenCalled();
    changeVisibility(true);
    expect(veil.cover).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(15000);
    expect(api.queryPermissionVersion).not.toHaveBeenCalled();
    changeVisibility(false);
    window.dispatchEvent(new Event('focus'));
    expect(api.queryPermissionVersion).toHaveBeenCalledOnce();
    expect(veil.release).not.toHaveBeenCalled();
    pending.resolve({ data: 'v1' });
    await vi.advanceTimersByTimeAsync(0);
    expect(veil.release).toHaveBeenCalledOnce();
    expect(captureSession()).toEqual(session);
    expect(routes.replace).not.toHaveBeenCalled();
    expect(api.queryInfo).not.toHaveBeenCalled();
  });

  it.each(['v1', 'v2'])('丢弃隐藏前返回的旧版本检查 %s，新的检查才可解罩或换代', async (late) => {
    const first = later<{ data: string }>();
    const fresh = later<{ data: string }>();
    api.queryPermissionVersion.mockReturnValueOnce(first.promise).mockReturnValueOnce(fresh.promise);
    window.dispatchEvent(new Event('focus'));
    changeVisibility(true);
    changeVisibility(false);
    first.resolve({ data: late });
    await vi.advanceTimersByTimeAsync(0);
    expect(api.queryPermissionVersion).toHaveBeenCalledTimes(2);
    expect(veil.release).not.toHaveBeenCalled();
    expect(api.queryInfo).not.toHaveBeenCalled();
    expect(useUserStore().permissionRefreshing).toBe(false);
    fresh.resolve({ data: 'v1' });
    await vi.advanceTimersByTimeAsync(0);
    expect(veil.release).toHaveBeenCalledOnce();
  });

  it('恢复后网络不通保持遮蔽，不丢草稿，不自动重放写入', async () => {
    api.queryPermissionVersion.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ data: 'v1' });
    const session = captureSession();
    changeVisibility(true);
    changeVisibility(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(veil.update).toHaveBeenLastCalledWith('retry');
    expect(veil.release).not.toHaveBeenCalled();
    expect(captureSession()).toEqual(session);
    expect(api.queryInfo).not.toHaveBeenCalled();
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(0);
    expect(veil.release).toHaveBeenCalledOnce();
  });

  it('权限已经变化时必须完成新快照与新路由再解罩，后台返回的快照作废', async () => {
    const stale = later<typeof updated>();
    const fresh = later<typeof updated>();
    api.queryInfo.mockReturnValueOnce(stale.promise).mockReturnValueOnce(fresh.promise);
    routes.resolve.mockReturnValue({ name: '404' });
    changeVisibility(true);
    changeVisibility(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(useUserStore().permissionRefreshing).toBe(true);
    changeVisibility(true);
    changeVisibility(false);
    stale.resolve(updated);
    await vi.advanceTimersByTimeAsync(0);
    expect(api.queryInfo).toHaveBeenCalledTimes(2);
    expect(veil.release).not.toHaveBeenCalled();
    expect(routes.replace).not.toHaveBeenCalled();
    fresh.resolve(updated);
    await vi.advanceTimersByTimeAsync(0);
    expect(routes.replace).toHaveBeenCalledWith('/home');
    expect(useUserStore()).toMatchObject({ permissionVersion: 'v2', permissionRefreshing: false });
    expect(veil.release).toHaveBeenCalledOnce();
  });

  it('另一标签页换号后保持隔离，不用旧身份请求也不删除新账号', async () => {
    changeVisibility(true);
    storage.set(localKey.USER_TOKEN, 'other-session');
    rotateLoginStamp();
    changeVisibility(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(veil.update).toHaveBeenLastCalledWith('changed');
    expect(veil.release).not.toHaveBeenCalled();
    expect(api.queryPermissionVersion).not.toHaveBeenCalled();
    expect(storage.get(localKey.USER_TOKEN)).toBe('other-session');
  });

  it('真正的退出登录并回到登录页，才可解除遮罩', async () => {
    changeVisibility(true);
    expect(veil.release).not.toHaveBeenCalled();
    routes.currentRoute.value.path = '/login';
    useUserStore().clearLocalSession();
    await vi.advanceTimersByTimeAsync(0);
    expect(veil.release).toHaveBeenCalledOnce();
    changeVisibility(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(api.queryPermissionVersion).not.toHaveBeenCalled();
  });

  it('页面缓存返回重新查版本，停止后不再监听', async () => {
    api.queryPermissionVersion.mockResolvedValue({ data: 'v1' });
    window.dispatchEvent(new Event('pagehide'));
    expect(veil.cover).toHaveBeenCalledOnce();
    window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
    await vi.advanceTimersByTimeAsync(0);
    expect(veil.release).toHaveBeenCalledOnce();
    stop();
    window.dispatchEvent(new Event('pagehide'));
    changeVisibility(true);
    changeVisibility(false);
    await vi.advanceTimersByTimeAsync(15000);
    expect(veil.cover).toHaveBeenCalledOnce();
    expect(api.queryPermissionVersion).toHaveBeenCalledOnce();
  });

  it('登录在后台完成立即补上遮蔽', async () => {
    useUserStore().clearLocalSession();
    await vi.advanceTimersByTimeAsync(0);
    changeVisibility(true);
    expect(veil.cover).not.toHaveBeenCalled();
    useUserStore().setUserLoginInfo(account, { newLogin: true, loginStamp: rotateLoginStamp() });
    await vi.advanceTimersByTimeAsync(0);
    expect(veil.cover).toHaveBeenCalledOnce();
    expect(api.queryPermissionVersion).not.toHaveBeenCalled();
  });

  it('已登录的后台初始挂载立即遮蔽', async () => {
    stop();
    Object.assign(document, { hidden: true });
    stop = startPermissionSync();
    expect(veil.cover).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(10000);
    expect(api.queryPermissionVersion).not.toHaveBeenCalled();
  });
});
