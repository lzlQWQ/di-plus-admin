import { message } from 'ant-design-vue';
import { getActivePinia } from 'pinia';
import { loginApi } from '/@/api/system/login-api';
import { isCurrentSession, type SessionSnapshot } from '/@/lib/session-response';
import { useUserStore } from '/@/store/modules/system/user';
import type { Module } from './modules';

type User = ReturnType<typeof useUserStore>;
type Ticket = { minimum: number; retries: number };
type Batch = {
  user: User;
  session: SessionSnapshot;
  version: string;
  current: () => boolean;
  pending: Map<Module, Ticket>;
  scheduled: boolean;
};

const batches = new WeakMap<User, Batch>();

function schedule(batch: Batch, delay: number) {
  if (batch.scheduled) return;
  batch.scheduled = true;
  setTimeout(() => void read(batch), delay);
}

// 同一窗口只允许一个快照读取。请求期间再次发布的来源单独留给下一次，旧结果不能覆盖它。
async function read(batch: Batch) {
  const { user, pending, session, version, current } = batch;
  if (batches.get(user) !== batch) return;
  if (!current()) {
    batches.delete(user);
    return;
  }
  const sent = new Map(pending);
  const latest = () => [...sent.keys()].filter(source => sent.get(source) === pending.get(source));
  let accepted = false;
  try {
    const { data } = await loginApi.queryInfo({ sessionSnapshot: session, timeout: 10000, backgroundProbe: true });
    if (!current()) return;
    if (data && (data.token !== session.token || data.id !== user.id || data.permissionVersion !== version ||
        data.administratorFlag !== user.administratorFlag)) {
      // 异账号或权限换代由原登录流程处理，不能在本任务中采用新身份或再次读取。
      pending.clear();
      return;
    }
    const sources = latest();
    accepted = !sources.length || user.applyPublishedFields(sources, data, session, version);
  } catch {
    // 短时网络故障仅为仍有效的来源重试一次，不能让已提交的发布显示为失败。
  } finally {
    if (batches.get(user) === batch) {
      batch.scheduled = false;
      if (!current()) pending.clear();
      let expired = false;
      for (const source of latest()) {
        const ticket = sent.get(source)!;
        if (accepted || ticket.retries++ > 0) {
          pending.delete(source);
          if (!accepted) expired = true;
        }
      }
      if (expired) message.warning('扩展字段权限未能更新，请刷新页面后核对');
      if (pending.size) schedule(batch, accepted ? 120 : 2000);
      else batches.delete(user);
    }
  }
}

export function schedulePublishedGrants(source: Module, minimum: number, session: SessionSnapshot) {
  const pinia = getActivePinia();
  if (!pinia || !session.token || !isCurrentSession(session)) return;
  const user = useUserStore(pinia);
  const { id, permissionVersion: version, fieldPermissionMap, administratorFlag } = user;
  if (!id || !version || (!administratorFlag && !user.dynamicResources.has(source))) return;
  const current = () => user.permissionsReady && !user.permissionRefreshing && user.permissionVersion === version &&
    user.id === id && user.administratorFlag === administratorFlag && user.fieldPermissionMap === fieldPermissionMap &&
    user.hasBoundSession(session.token, session.loginStamp) && isCurrentSession(session);
  if (!current()) return;
  let batch = batches.get(user);
  if (!batch?.current()) {
    batch = { user, session, version, current, pending: new Map(), scheduled: false };
    batches.set(user, batch);
  }
  if ((batch.pending.get(source)?.minimum ?? 0) >= minimum) return;
  batch.pending.set(source, { minimum, retries: 0 });
  schedule(batch, 120);
}
