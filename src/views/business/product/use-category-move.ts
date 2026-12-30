import { computed, nextTick, onScopeDispose, ref, shallowRef } from 'vue';
import { message } from 'ant-design-vue';
import { errorReporter } from '/@/lib/error-reporter';
import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
import type { Id } from '/@/types/id';

interface Category {
  id: Id;
  version: number;
  parentId?: Id | null;
}

export function useCategoryMove(options: {
  selected: () => Category | null;
  allowed: () => boolean;
  blocked: () => boolean;
  move: (input: { id: Id; version: number; targetParentId: Id }) => Promise<unknown>;
  reload: () => Promise<void>;
  success: string;
}) {
  const moveModalOpen = ref(false);
  const moving = ref(false);
  const moveTargetParentId = ref<Id>();
  const source = shallowRef<{ id: Id; version: number; session: ReturnType<typeof captureSession> }>();
  const moveSaved = ref(false);
  const problem = ref('');
  let active = true;
  onScopeDispose(() => { active = false; });

  function available() {
    const row = options.selected();
    const initial = source.value;
    return !!initial && active && moveModalOpen.value && isCurrentSession(initial.session) &&
      options.allowed() && row?.id === initial.id && row.version === initial.version;
  }
  const moveIssue = computed(() => problem.value ||
    (moveModalOpen.value && !moving.value && !available() ? '分类或权限已变化，请关闭后重新选择。' : ''));
  function changed() {
    return !moving.value && !problem.value && available() && !options.blocked() && !!moveTargetParentId.value &&
      moveTargetParentId.value !== (options.selected()?.parentId || '0');
  }
  const canSaveMove = computed(changed);

  function openMoveModal() {
    const row = options.selected();
    if (!row || moveModalOpen.value || moving.value || !options.allowed() || options.blocked()) return;
    source.value = { id: row.id, version: row.version, session: captureSession() };
    moveTargetParentId.value = row.parentId || '0';
    problem.value = '';
    moveSaved.value = false;
    moveModalOpen.value = true;
  }

  async function handleConfirmMove() {
    const initial = source.value;
    const targetParentId = moveTargetParentId.value;
    if (!initial || !targetParentId || !changed()) return;
    const { id, version, session } = initial;
    const current = () => active && moveModalOpen.value && source.value === initial && isCurrentSession(session);
    moving.value = true;
    let committed = false;
    try {
      await options.move({ id, version, targetParentId });
      if (!current()) return;
      committed = true;
      moveSaved.value = true;
      message.success(options.success);
      if (options.allowed()) await options.reload();
      await nextTick();
      if (!current()) return;
      const row = options.selected();
      if (!options.allowed() || row?.id !== id || !Number.isSafeInteger(row.version) || row.version <= version ||
        (row.parentId || '0') !== targetParentId) {
        problem.value = '分类已移动，未能核对最新资料。请关闭后刷新核对。';
        return;
      }
      source.value = { id, version: row.version, session };
      moveTargetParentId.value = row.parentId || '0';
    } catch (error) {
      if (!current() || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
      const { code } = readSaveFailure(error);
      if (committed) problem.value = '分类已移动，未能读取最新资料。请关闭后刷新核对。';
      else if (!code || code === 30004) problem.value = '移动结果未知，请关闭后刷新核对。';
      else if ([30038, 30002, 30005].includes(code)) problem.value = '分类或权限已变化，请关闭后刷新核对。';
    } finally {
      if (active) moving.value = false;
    }
  }

  return { moveModalOpen, moving, moveTargetParentId, moveSaved, moveIssue, canSaveMove, openMoveModal, handleConfirmMove };
}
