import { inject, onMounted, onBeforeUnmount, onActivated, onDeactivated, ref, watch } from 'vue';
import { routerKey } from 'vue-router';
import { message } from 'ant-design-vue';
import { captureSession, isCurrentSession } from '/@/lib/session-response';
import type { Kind } from '/@/api/business/notice/notice-model';

// 只在目标页激活时消费一次制单跳转。切换路由、会话后不可自动打开上一条来源。
export function useMpsNotice(
  kind: Kind,
  ready: () => boolean,
  open: (from: { sourceId: string; mpsId?: string; warehouseId?: string; active: () => boolean }) => Promise<boolean>
) {
  const router = inject(routerKey, null);
  if (!router) return;
  const path = '/business/notice/' + kind + '/list';
  const active = ref(false);
  const validId = (id: unknown): id is string => typeof id === 'string' && /^[1-9]\d{0,18}$/.test(id);
  onMounted(() => (active.value = true));
  onActivated(() => (active.value = true));
  onDeactivated(() => (active.value = false));
  onBeforeUnmount(() => (active.value = false));
  watch(
    () => {
      const route = router.currentRoute.value;
      return active.value && ready() && route.path === path && (route.query.production || route.query.mps) ? route : undefined;
    },
    async (route) => {
      if (!route) return;
      const session = captureSession();
      const { production: sourceId, mps: mpsId, warehouseId, ...query } = route.query;
      const current = () => active.value && isCurrentSession(session) && router.currentRoute.value.path === path;
      try {
        if ((await router.replace({ path, hash: route.hash, query })) || !current()) return;
        if (!validId(sourceId) || (mpsId !== undefined && !validId(mpsId)) || (warehouseId !== undefined && !validId(warehouseId))) {
          return message.warning('来源入口已失效，请重新打开');
        }
        if (!(await open({ sourceId, ...(mpsId ? { mpsId } : {}), ...(warehouseId ? { warehouseId } : {}), active: current })) && current()) {
          message.info('请先完成当前操作，再从来源转入通知');
        }
      } catch {
        if (current()) message.warning('无法打开制单，请重新核对来源');
      }
    },
    { flush: 'post' }
  );
}
