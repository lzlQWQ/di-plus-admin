import { inject, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue';
import { routerKey } from 'vue-router';
import { message } from 'ant-design-vue';
import { modules } from '/@/components/business/design/modules';
import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
import { errorReporter } from '/@/lib/error-reporter';
import type { Id } from '/@/types/id';

// 只有目标页处于活动状态时才消费一次跳转。目标页使用原详情请求，继续校验记录范围和字段权限。
export function useUsageLink(resource: string, loading: () => boolean, open: (id: Id) => unknown) {
  const router = inject(routerKey, null);
  const path = Object.entries(modules).find(([key]) => key === resource)?.[1].path;
  if (!router || !path) return;
  const active = ref(false);
  onMounted(() => (active.value = true));
  onActivated(() => (active.value = true));
  onDeactivated(() => (active.value = false));
  onBeforeUnmount(() => (active.value = false));
  watch(
    () => {
      const route = router.currentRoute.value;
      if (active.value && route.path === path && !loading()) return route.query.usageId;
    },
    async (id) => {
      if (typeof id !== 'string' || !/^[1-9]\d{0,18}$/.test(id)) return;
      const session = captureSession();
      const { query, hash } = router.currentRoute.value;
      try {
        if (await router.replace({ path, hash, query: { ...query, usageId: undefined } })) return;
        await nextTick();
        if (!active.value || router.currentRoute.value.path !== path || !isCurrentSession(session)) return;
        if ((await open(id)) === false && isCurrentSession(session)) {
          message.info('请先关闭当前详情或完成正在进行的操作，再打开关联记录');
        }
      } catch (error) {
        if (isCurrentSession(session) && !isStaleSessionError(error)) errorReporter.captureError(error);
      }
    },
    { flush: 'post' }
  );
}
