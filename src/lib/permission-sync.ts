import { nextTick, watch } from 'vue';
import { Modal, message } from 'ant-design-vue';
import { loginApi } from '/@/api/system/login-api';
import { dictApi } from '/@/api/support/dict-api';
import { HOME_PAGE_PATH, PAGE_PATH_LOGIN } from '/@/constants/common-const';
import { buildRoutes, clearDynamicRoutes, router } from '/@/router';
import { useDictStore } from '/@/store/modules/system/dict';
import { useUserStore } from '/@/store/modules/system/user';
import type { LoginResultInput } from '/@/types/user';
import { captureSession, isCurrentSession, isStaleSessionError } from './session-response';
import { errorReporter } from './error-reporter';
import { createPermissionReturn } from './permission-return';

const interval = 5000;

// 每个标签页独立检查，避免同一账号的另一个标签页抢先消费更新。
export function startPermissionSync() {
  const veil = createPermissionReturn();
  const user = useUserStore();
  let running = false;
  let stopped = false;
  let background = false;
  let revision = 0;
  let failures = 0;
  let timer: ReturnType<typeof setTimeout>;

  function hide() {
    if (stopped || background) return;
    background = true;
    ++revision;
    clearTimeout(timer);
    if (user.getToken) veil.cover();
  }

  function visibility() {
    if (document.hidden) return hide();
    background = false;
    void check();
  }

  function restore(event: PageTransitionEvent) {
    if (event.persisted && background) visibility();
  }

  // 静态确认框和字典不随 RouterView 卸载。真实会话换代时同步清掉，普通聚焦不触发。
  const stopGenerationWatch = watch(
    () => user.sessionGeneration,
    () => {
      Modal.destroyAll();
      useDictStore().$reset();
    },
    { flush: 'sync' }
  );

  // 真正登出时，等旧视图卸载、进入登录页才可揭开。不能替其他标签页清理新账号。
  const stopLoginWatch = watch(
    () => user.getToken ? 'active' : router.currentRoute.value.path === PAGE_PATH_LOGIN ? 'login' : 'leaving',
    (state) => {
      if (state === 'login') veil.release();
      // 切走时还停留在登录页，登录请求也可能在后台才完成。
      if (state === 'active' && background) veil.cover();
    },
    { flush: 'post' }
  );

  async function check() {
    if (document.hidden) return hide();
    if (running || stopped || background) return;
    const start = revision;
    clearTimeout(timer);
    running = true;
    let snapshot = captureSession();
    const current = () => !stopped && !background && start === revision && !document.hidden && isCurrentSession(snapshot);
    try {
      if (!user.getToken || !current()) {
        if (user.getToken) veil.update('changed');
        return;
      }
      veil.update('pending');
      if (!user.permissionRefreshing) {
        const { data: version } = await loginApi.queryPermissionVersion({ sessionSnapshot: snapshot, timeout: interval });
        if (!current()) return;
        if (typeof version !== 'string' || !version) throw new Error('权限版本响应无效');
        if (version === user.permissionVersion) {
          failures = 0;
          veil.release();
          return;
        }

        // 先移除旧页面、缓存和独立弹窗，避免撤权后仍能看到旧数据或操作旧表单。
        user.suspendPermissions();
        snapshot = captureSession();
        clearDynamicRoutes();
      }

      const { data } = await loginApi.queryInfo({ sessionSnapshot: snapshot, timeout: 10000 });
      if (!current()) return;
      const info: LoginResultInput = data;
      if (info?.token !== snapshot.token || info.id !== user.id || !info.permissionVersion ||
          !Array.isArray(info.menuList) || !Array.isArray(info.fieldPermissions)) {
        throw new Error('权限快照不完整或账号不一致');
      }
      user.setUserLoginInfo(info);
      buildRoutes();
      user.prunePermissionTabs(new Set(router.getRoutes().map((route) => String(route.name))));
      const route = router.currentRoute.value;
      const menuId = route.meta.id;
      // 同路径也要重新匹配新路由记录。无权访问时不把旧查询参数带到首页。
      const revoked = menuId != null && router.resolve(route.path).name !== route.name;
      if (revoked) {
        await router.replace(HOME_PAGE_PATH);
      } else if (menuId != null) {
        await router.replace({ path: route.path, query: route.query, hash: route.hash, force: true });
      }
      if (!current()) return;
      if (user.hasPermission('support:dict:query')) {
        try {
          const result = await dictApi.queryDataList({ sessionSnapshot: snapshot, timeout: 10000 });
          if (current()) useDictStore().initData(result.data);
        } catch (error) {
          if (current() && !isStaleSessionError(error)) errorReporter.captureError(error);
        }
      }
      if (!current()) return;
      user.permissionVersion = info.permissionVersion;
      user.permissionRefreshing = false;
      failures = 0;
      await nextTick();
      if (!current()) return;
      veil.release();
      message.info(revoked ? '当前页面访问权限已取消，已返回首页' : '权限已自动更新');
    } catch (error) {
      if (current() && !isStaleSessionError(error)) {
        // 已检测到换代时保持旧视图关闭，网络恢复后继续获取新快照，不重试任何写请求。
        if (!failures) errorReporter.captureError(error);
        failures = Math.min(failures + 1, 3);
        veil.update('retry');
      }
    } finally {
      running = false;
      if (!stopped && !background) {
        // 隐藏前的在途请求不能证明本次返回后的权限，等它结束马上重新检查。
        if (start !== revision) void check();
        else timer = setTimeout(check, interval * 2 ** failures);
      }
    }
  }

  if (document.hidden) hide();
  else timer = setTimeout(check, interval);
  document.addEventListener('visibilitychange', visibility);
  window.addEventListener('pagehide', hide);
  window.addEventListener('pageshow', restore);
  window.addEventListener('focus', check);
  window.addEventListener('online', check);
  return () => {
    stopped = true;
    clearTimeout(timer);
    stopLoginWatch();
    stopGenerationWatch();
    veil.release();
    document.removeEventListener('visibilitychange', visibility);
    window.removeEventListener('pagehide', hide);
    window.removeEventListener('pageshow', restore);
    window.removeEventListener('focus', check);
    window.removeEventListener('online', check);
  };
}
