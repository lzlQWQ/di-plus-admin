import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive } from 'vue';
import { routerKey, type Router } from 'vue-router';
import { node, renderer } from '/@/test-utils/renderer';
import { useRolePosition, type RolePosition } from '../role-position';

const user = reactive({
  id: '7',
  loginStamp: 'login-a',
  getToken: 'first',
  sessionGeneration: 10,
  permissionRefreshing: false,
  permissionsReady: true,
});
let ownsLogin = true;
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));
vi.mock('/@/lib/session-response', () => ({
  captureSession: () => ({ token: user.getToken, loginStamp: user.loginStamp, generation: user.sessionGeneration }),
  isCurrentSession: () => ownsLogin,
}));

const position: RolePosition = { roleId: '220', tab: 'field' };

function mount(router?: Router) {
  let restored: RolePosition | undefined;
  const app = renderer.createApp(defineComponent({
    setup() {
      restored = useRolePosition(() => position).value;
      return () => h('div');
    },
  }));
  if (router) app.provide(routerKey, router);
  app.mount(node('root'));
  return { restored, unmount: () => app.unmount() };
}

function rebuild(router?: Router) {
  const previous = mount(router);
  user.permissionRefreshing = true;
  user.sessionGeneration++;
  user.permissionsReady = false;
  previous.unmount();
  user.permissionsReady = true;
  user.permissionRefreshing = false;
}

function read() {
  const current = mount();
  current.unmount();
  return current.restored;
}

describe('角色页权限换代位置', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    ownsLogin = true;
    Object.assign(user, { id: '7', loginStamp: 'login-a', sessionGeneration: 10, getToken: 'first', permissionsReady: true, permissionRefreshing: false });
  });
  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  it('权限同步卸载再挂载时只允许一次恢复，普通关闭不保留', () => {
    expect(read()).toBeUndefined();
    rebuild();
    expect(read()).toEqual(position);
    expect(read()).toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(['换账号', '同账号重登', '登出', '新增换代', '登录标记失效', '权限未就绪', '超时'])('%s 时不恢复旧位置', (reason) => {
    rebuild();
    if (reason === '换账号') user.id = '8';
    if (reason === '同账号重登') user.loginStamp = 'login-b';
    if (reason === '登出') user.getToken = '';
    if (reason === '新增换代') user.sessionGeneration++;
    if (reason === '登录标记失效') ownsLogin = false;
    if (reason === '权限未就绪') user.permissionsReady = false;
    if (reason === '超时') vi.advanceTimersByTime(60_001);
    expect(read()).toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('授权失效转去其他路由后释放位置和路由监听', () => {
    let navigated!: (to: { name: string }) => void;
    const stop = vi.fn();
    const router = {
      currentRoute: { value: { name: 'role' } },
      afterEach: (fn: typeof navigated) => { navigated = fn; return stop; },
    } as unknown as Router;
    rebuild(router);
    navigated({ name: 'home' });
    expect(stop).toHaveBeenCalledOnce();
    expect(read()).toBeUndefined();
  });
});
