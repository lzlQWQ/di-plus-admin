import { ref } from 'vue';
import { captureSession, isCurrentSession } from '/@/lib/session-response';
import { modules, type Module } from './modules';

// 仅保存已确认发布的最低版本。PUT 不返回版本，引用视图无需等待编辑器回读成功。
export const published = ref<Partial<Record<Module, number>>>({});
// 来自不同窗口的发布可乱序到达。更高的纯布局版本不能替代目录复核。
const catalogRevisions = new Map<Module, number>();

function invalidate(source: Module, minimum: number, catalog: boolean) {
  if (!Object.hasOwn(modules, source) || modules[source].source !== source ||
    !Number.isSafeInteger(minimum) || minimum < 1) return false;
  const newerLayout = minimum > (published.value[source] ?? 0);
  const newerCatalog = catalog && minimum > (catalogRevisions.get(source) ?? 0);
  if (!newerLayout && !newerCatalog) return false;
  if (newerLayout) published.value[source] = minimum;
  if (newerCatalog) {
    catalogRevisions.set(source, minimum);
    // 信号不携带字段或权限。仅当前会话可请求自己的有效授权，旧窗口不得替新会话写入。
    const session = captureSession();
    if (session.token && isCurrentSession(session)) {
      void import('./published-grants').then(({ schedulePublishedGrants }) => {
        if (isCurrentSession(session)) schedulePublishedGrants(source, minimum, session);
      }).catch(() => {
        if (isCurrentSession(session)) console.warn('无法加载扩展字段权限，请刷新页面后核对');
      });
    }
  }
  return true;
}

// 同源窗口只交换资源、版本和目录变动标记。各窗口独立按当前会话请求布局及引用值。
let channel: BroadcastChannel | undefined;
if (typeof window !== 'undefined' && typeof window.BroadcastChannel === 'function') {
  try {
    channel = new window.BroadcastChannel('di-plus:page-layout:v1');
    channel.onmessage = ({ data }) => {
      if (typeof data?.source === 'string') invalidate(data.source, data.minimum, data.catalog === true);
    };
    import.meta.hot?.dispose(() => channel?.close());
  } catch {
    // 禁用窗口通信时仍保留本页的同步失效与服务端版本检查。
  }
}

export function invalidatePublished(source: Module, previous: number, catalog = false) {
  const minimum = previous + 1;
  if (!invalidate(source, minimum, catalog)) return;
  try {
    channel?.postMessage({ source, minimum, ...(catalog ? { catalog: true } : {}) });
  } catch {
    // 关闭或重载中的窗口不能使已经成功的 PUT 呈现为失败。
  }
}
