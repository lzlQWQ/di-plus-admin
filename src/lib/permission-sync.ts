import { Modal, message } from 'ant-design-vue';
import { loginApi } from '/@/api/system/login-api';
import { dictApi } from '/@/api/support/dict-api';
import { HOME_PAGE_PATH } from '/@/constants/common-const';
import { buildRoutes, clearDynamicRoutes, router } from '/@/router';
import { useDictStore } from '/@/store/modules/system/dict';
import { useUserStore } from '/@/store/modules/system/user';
import type { LoginResultInput } from '/@/types/user';
import { captureSession, isCurrentSession, isStaleSessionError } from './session-response';
import { errorReporter } from './error-reporter';

const interval = 5000;

// 每个标签页独立检查，避免同一账号的另一个标签页抢先消费更新。
export function startPermissionSync() {
  const user = useUserStore();
  let running = false;
  let stopped = false;
  let failures = 0;
  let timer: ReturnType<typeof setTimeout>;

  async function check() {
    if (running || stopped) return;
    clearTimeout(timer);
    running = true;
    let snapshot = captureSession();
    const current = () => !stopped && isCurrentSession(snapshot);
    try {
      if (!user.getToken || !current() || document.hidden) return;
      if (!user.permissionRefreshing) {
        const { data: version } = await loginApi.queryPermissionVersion({ sessionSnapshot: snapshot, timeout: interval });
        if (!current()) return;
        if (typeof version !== 'string' || !version) throw new Error('权限版本响应无效');
        if (version === user.permissionVersion) {
          failures = 0;
          return;
        }

        // 先移除旧页面、缓存和独立弹窗，避免撤权后仍能看到旧数据或操作旧表单。
        user.suspendPermissions();
        snapshot = captureSession();
        Modal.destroyAll();
        clearDynamicRoutes();
        useDictStore().$reset();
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
      message.info(revoked ? '当前页面访问权限已取消，已返回首页' : '权限已自动更新');
    } catch (error) {
      if (current() && !isStaleSessionError(error)) {
        // 已检测到换代时保持旧视图关闭，网络恢复后继续获取新快照，不重试任何写请求。
        if (!failures) errorReporter.captureError(error);
        failures = Math.min(failures + 1, 3);
      }
    } finally {
      running = false;
      if (!stopped) timer = setTimeout(check, interval * 2 ** failures);
    }
  }

  timer = setTimeout(check, interval);
  document.addEventListener('visibilitychange', check);
  window.addEventListener('focus', check);
  window.addEventListener('online', check);
  return () => {
    stopped = true;
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', check);
    window.removeEventListener('focus', check);
    window.removeEventListener('online', check);
  };
}
