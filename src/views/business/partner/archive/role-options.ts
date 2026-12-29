import { onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue';
import { roleApi } from '/@/api/system/role-api';
import { errorReporter } from '/@/lib/error-reporter';
import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
import { useUserStore } from '/@/store/modules/system/user';
import type { Id } from '/@/types/id';

/** 角色目录仅在当前档案内使用。已有角色需要回显，空字段等待用户展开。 */
export function useArchiveRoleOptions(open: Ref<boolean>, allowed: () => boolean) {
  const user = useUserStore();
  const roleOptions = shallowRef<Array<{ value: Id; label: string }>>([]);
  const rolesLoading = ref(false);
  let revision = 0;
  let loaded = false;
  function resetRoles() {
    revision++;
    loaded = rolesLoading.value = false;
    roleOptions.value = [];
  }
  watch([open, allowed, () => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap], resetRoles, { flush: 'sync' });
  onScopeDispose(resetRoles);

  async function loadRoles(needed: boolean) {
    if (!needed || !open.value || !allowed() || rolesLoading.value || loaded) return;
    const token = revision;
    const session = captureSession();
    const current = () => token === revision && open.value && allowed() && isCurrentSession(session);
    rolesLoading.value = true;
    try {
      const { data } = await roleApi.queryAll();
      if (!current()) return;
      const rows: Array<{ id: Id; roleName?: string; name?: string }> = Array.isArray(data) ? data : [];
      roleOptions.value = rows.map((row) => ({ value: row.id, label: row.roleName || row.name || '—' }));
      loaded = true;
    } catch (error) {
      if (current() && !isStaleSessionError(error)) errorReporter.captureError(error);
    } finally {
      if (token === revision) rolesLoading.value = false;
    }
  }
  return { roleOptions, rolesLoading, loadRoles, resetRoles };
}
