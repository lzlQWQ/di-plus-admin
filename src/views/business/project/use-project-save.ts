import { onScopeDispose, ref, watch } from 'vue';
import { message } from 'ant-design-vue';
import { projectApi } from '/@/api/business/project/project-api';
import type { Kind, Project } from '/@/api/business/project/project-model';
import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
import { useUserStore } from '/@/store/modules/system/user';

/** 项目、企划分配与结算接口都返回项目主键。写入成功后只能按该键重读，不能重发原操作。 */
export function useProjectSave(kind: Kind, readable: () => boolean, clear: () => void, reload: (id?: string) => void) {
  const api = projectApi(kind);
  const user = useUserStore();
  const resource = kind === 'design' ? 'designTask' : 'bidProject';
  const busy = ref(false);
  const blocked = ref('');
  let owner: { session: ReturnType<typeof captureSession> } | undefined;
  function begin() {
    const target = { session: captureSession() };
    owner = target;
    blocked.value = '';
    return () => owner === target && isCurrentSession(target.session) && readable() && !blocked.value;
  }
  function end() {
    owner = undefined;
    blocked.value = '';
  }
  onScopeDispose(end);
  function invalidate(reason: string) {
    blocked.value = reason;
    clear();
    return false;
  }
  watch([readable, () => user.permissionVersion, () => user.fieldPermissionMap], () => {
    if (owner) invalidate('查看权限已变化，请重新打开核对。');
  });

  async function persist(
    previous: Project | undefined,
    submit: () => Promise<string>,
    apply: (detail: Project) => boolean | Promise<boolean>,
    success: string
  ) {
    const target = owner;
    if (!target || !isCurrentSession(target.session) || busy.value || blocked.value || !readable()) return false;
    if (previous && (!previous.id || !Number.isSafeInteger(previous.version) || previous.version < 0))
      return invalidate('项目版本不完整，请重新打开核对。');
    const current = () => target === owner && isCurrentSession(target.session);
    const stale = () => invalidate('已保存，未能核对最新详情，请关闭后从列表重新打开。');
    busy.value = true;
    let saved = false;
    let id = previous?.id;
    try {
      const result = await submit();
      if (!current()) return false;
      saved = true;
      if (typeof result !== 'string' || !result.trim() || (previous && previous.id !== result) || blocked.value || !readable()) return stale();
      id = result;
      const detail = await api.detail(id);
      if (!current()) return false;
      if (
        blocked.value ||
        !readable() ||
        detail?.id !== id ||
        !Number.isSafeInteger(detail.version) ||
        detail.version < 0 ||
        (previous && detail.version <= previous.version) ||
        (user.canViewField(resource, 'status') && !detail.status)
      )
        return stale();
      if (user.canViewField(resource, 'lines')) {
        const rows = detail.lines;
        if (!rows?.length || rows.some((row) => typeof row.id !== 'string' || !row.id) || new Set(rows.map((row) => row.id)).size !== rows.length)
          return stale();
      }
      const complete = await apply(detail);
      if (!current()) return false;
      if (!complete || blocked.value || !readable()) return stale();
      message.success(success);
      return true;
    } catch (error) {
      if (!current()) return false;
      if (saved) return stale();
      const { code } = readSaveFailure(error);
      if (code === 30005 || !readable()) return invalidate('权限已变化，请重新打开核对。');
      if (code === 30038) blocked.value = '项目已变化，请刷新核对后再操作。';
      if (code == null || code === 30004) blocked.value = '请求结果未知，请刷新核对后再操作。';
      // 普通校验错误由统一请求层提示，允许修改后重试。
      return false;
    } finally {
      if (target === owner) busy.value = false;
      if (saved && current() && user.hasPermission('project:' + kind + ':query')) reload(id);
    }
  }
  return { api, busy, blocked, begin, end, persist };
}
