import { effectScope, inject, onActivated, onDeactivated, onScopeDispose, shallowRef, watch } from 'vue';
import { routerKey, type Router } from 'vue-router';
import { captureSession, isCurrentSession } from '/@/lib/session-response';
import { useUserStore } from '/@/store/modules/system/user';
import type { Id } from '/@/types/id';
import type { FieldPosition } from './components/role-field-permission/position';
import type { MenuPosition, ScopePosition } from './permission-position';

export type RoleTab = 'menu' | 'scope' | 'field' | 'users' | 'review';
export interface RolePosition {
  roleId: Id;
  tab?: RoleTab;
  workspaceTop?: number;
  menu?: MenuPosition;
  scope?: ScopePosition;
  field?: FieldPosition;
}

type User = ReturnType<typeof useUserStore>;
interface Pending {
  owner: Id;
  stamp: string;
  generation: number;
  position: RolePosition;
  cancel: () => void;
}

// 仅限本标签页的下一次权限重建。退出、重新登录、切号、再次换代或超时都释放定位信息。
const suspended = new WeakMap<User, Pending>();

function sameLogin(user: User) {
  const now = captureSession();
  return !!user.id && !!now.token && now.token === user.getToken && now.loginStamp === user.loginStamp && isCurrentSession(now);
}

function suspend(user: User, position: RolePosition | undefined, router: Router | null) {
  suspended.get(user)?.cancel();
  if (!position?.roleId || !user.permissionRefreshing || !sameLogin(user)) return;
  const scope = effectScope(true);
  const pending: Pending = {
    owner: user.id,
    stamp: user.loginStamp,
    generation: user.sessionGeneration + 1,
    position,
    cancel() {
      if (suspended.get(user) === pending) suspended.delete(user);
      scope.stop();
    },
  };
  suspended.set(user, pending);
  scope.run(() => {
    const timer = setTimeout(pending.cancel, 60_000);
    onScopeDispose(() => clearTimeout(timer));
    if (router) {
      const name = router.currentRoute.value.name;
      const stop = router.afterEach((to, _from, failure) => {
        if (!failure && to.name !== name) pending.cancel();
      });
      onScopeDispose(stop);
    }
    watch(
      () => [user.id, user.loginStamp, user.sessionGeneration, !!user.getToken] as const,
      ([id, stamp, generation, loggedIn]) => {
        if (!loggedIn || id !== pending.owner || stamp !== pending.stamp || generation !== pending.generation) pending.cancel();
      },
      { flush: 'sync' }
    );
  });
}

function take(user: User) {
  const pending = suspended.get(user);
  if (!pending) return;
  pending.cancel();
  if (user.permissionRefreshing || !user.permissionsReady || user.id !== pending.owner || user.loginStamp !== pending.stamp ||
      user.sessionGeneration !== pending.generation || !sameLogin(user)) return;
  return pending.position;
}

export function useRolePosition(read: () => RolePosition | undefined) {
  const user = useUserStore();
  const router = inject(routerKey, null);
  const resume = shallowRef(take(user));
  let active = true;
  onActivated(() => { active = true; });
  onDeactivated(() => { active = false; resume.value = undefined; });
  // suspendPermissions 在推进会话序号与清理权限之前置位。同步取得坐标，不保留组件、令牌和权限草稿。
  watch(() => user.permissionRefreshing, (refreshing) => {
    if (active && refreshing) suspend(user, read(), router);
  }, { flush: 'sync' });
  return resume;
}
