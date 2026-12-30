import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue';
import { message } from 'ant-design-vue';
import { categoryApi } from '/@/api/business/partner/category/category-api';
import type { PartnerArchiveType, PartnerCategoryVO } from '/@/api/business/partner/category/category-model';
import { useUserStore } from '/@/store/modules/system/user';
import { errorReporter } from '/@/lib/error-reporter';
import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
import type { Id } from '/@/types/id';
import { savedRecord } from '../archive/saved-record';

/** 分类列表及侧栏树的移动窗口共用同一份目标记录、上级及版本校验。 */
export function useCategoryMove(
  type: () => PartnerArchiveType,
  allowed: () => boolean,
  read: (id: Id) => Promise<PartnerCategoryVO | undefined>
) {
  const user = useUserStore();
  const moveTarget = shallowRef<PartnerCategoryVO>();
  const moveParentId = ref<Id>();
  const moveSubmitting = ref(false);
  const moveBlocked = ref('');
  let generation = 0;
  const moveModalOpen = computed(() => !!moveTarget.value);
  const canConfirmMove = computed(() => allowed() && !moveBlocked.value && moveTarget.value &&
    (moveTarget.value.parentId ?? null) !== (moveParentId.value ?? null));

  function beginMove(row: PartnerCategoryVO) {
    if (moveSubmitting.value || !allowed()) return;
    moveTarget.value = { ...row };
    moveParentId.value = row.parentId ?? undefined;
    moveBlocked.value = '';
  }

  function reset() {
    generation += 1;
    moveTarget.value = undefined;
    moveParentId.value = undefined;
    moveBlocked.value = '';
    moveSubmitting.value = false;
  }
  const closeMoveModal = () => { if (!moveSubmitting.value) reset(); };
  watch(() => [type(), user.loginStamp, user.permissionVersion] as const, reset);
  onScopeDispose(reset);

  async function confirmMove() {
    const target = moveTarget.value;
    if (!target || moveSubmitting.value || !canConfirmMove.value) return;
    const snapshot = captureSession();
    const archiveType = type();
    const pending = ++generation;
    const unavailable = '分类已移动，未能核对最新上级或版本。请关闭窗口并刷新核对。';
    let committed = false;
    const current = () => moveTarget.value === target && isCurrentSession(snapshot) && archiveType === type();
    const parentId = moveParentId.value ?? null;
    moveSubmitting.value = true;
    try {
      await categoryApi.move(archiveType, { id: target.id, version: target.version, parentId });
      if (!current()) return;
      message.success('移动成功');
      committed = true;
      const latest = await read(target.id);
      if (!current()) return;
      if (!savedRecord(latest, target.id, target.version) || (latest.parentId ?? null) !== parentId) {
        moveBlocked.value = unavailable;
        return;
      }
      moveTarget.value = { ...latest };
      moveParentId.value = latest.parentId ?? undefined;
      moveBlocked.value = '';
    } catch (error) {
      if (!current() || isStaleSessionError(error)) return;
      if (committed) {
        moveBlocked.value = unavailable;
        return;
      }
      errorReporter.captureError(error);
      const { code } = readSaveFailure(error);
      if (!code || code === 30004) moveBlocked.value = '请求结果未知，请关闭窗口并刷新核对。';
      else if ([30002, 30005, 30038].includes(code)) moveBlocked.value = '数据或权限已变化，请重新选择分类。';
    } finally {
      if (pending === generation) moveSubmitting.value = false;
    }
  }
  return { moveTarget, moveParentId, moveSubmitting, moveBlocked, moveModalOpen, canConfirmMove, beginMove, closeMoveModal, confirmMove };
}
