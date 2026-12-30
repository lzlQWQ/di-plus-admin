import { computed, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue';
import { message } from 'ant-design-vue';
import { useRecordAction } from '/@/components/business/record-action';
import { errorReporter } from '/@/lib/error-reporter';
import { isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
import { useUserStore } from '/@/store/modules/system/user';
import type { Id } from '/@/types/id';

type Target = { id: Id; version: number };
type Choice = { value: Id; disabled?: boolean; children?: Choice[] };
type MoveEditor<Row extends Target> = {
  busy: Ref<boolean>;
  blocked: () => boolean;
  allowed: () => boolean;
  leave?: () => Promise<boolean>;
  rows: () => readonly Row[];
  choices: Readonly<Ref<Choice[]>>;
  parent: (row: Row) => Id | null | undefined;
  submit: (items: Target[], id: Id) => Promise<unknown>;
  refresh: () => Promise<boolean>;
};

function selectable(choices: Choice[], id: Id): boolean {
  return choices.some((node) => (node.value === id && !node.disabled) || (node.children && selectable(node.children, id)));
}

// 改上级和批量改分类共用目标校验。回读后必须仍是原选区，不能将缺失行替换为新定位行。
export function useProcessMove<Row extends Target>(editor: MoveEditor<Row>) {
  const actions = useRecordAction({ targets: editor.rows, blocked: editor.blocked, leave: editor.leave });
  const user = useUserStore();
  const selection = shallowRef<ReturnType<typeof actions.capture>>();
  const moveModalOpen = ref(false);
  const moveTarget = ref<Id>();
  const moveMessage = ref('');
  const moveLocked = ref(false);
  const moveCount = computed(() => selection.value?.items.length ?? 0);
  const permitted = () => user.permissionsReady && editor.allowed();
  const moveDisabled = computed(() => {
    const id = moveTarget.value;
    return !id || moveLocked.value || editor.busy.value || !selection.value?.valid() ||
      !selectable(editor.choices.value, id) || editor.rows().every((row) => editor.parent(row) === id);
  });
  function close() {
    moveModalOpen.value = false;
    selection.value = undefined;
    moveTarget.value = undefined;
  }
  onScopeDispose(close);
  watch([() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, () => user.permissionsReady], close, { flush: 'sync' });
  watch(() => moveModalOpen.value && !editor.busy.value && !moveLocked.value && !selection.value?.valid(), (stale) => {
    if (stale) close();
  });

  function openMoveModal() {
    if (moveModalOpen.value || editor.busy.value) return;
    const action = actions.capture(permitted);
    if (!action) return;
    selection.value = action;
    moveTarget.value = action.items.length === 1 ? editor.parent(editor.rows()[0]) ?? undefined : undefined;
    moveLocked.value = false;
    moveMessage.value = '';
    moveModalOpen.value = true;
  }

  async function confirmMove() {
    const action = selection.value;
    const id = moveTarget.value;
    if (!action || !id || !moveModalOpen.value || moveDisabled.value || !action.valid()) return;
    const current = () => moveModalOpen.value && selection.value === action && isCurrentSession(action.session);
    if (!(await action.prepare()) || !current() || moveTarget.value !== id || moveDisabled.value || !action.valid()) return;
    editor.busy.value = true;
    moveMessage.value = '';
    let committed = false;
    let refreshed = false;
    try {
      await editor.submit(action.items, id);
      if (!current()) return;
      committed = true;
      refreshed = await editor.refresh();
    } catch (error) {
      if (!current() || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
      if (!committed) {
        const { code } = readSaveFailure(error);
        if (!code || code === 30004 || code === 30038 || code === 30002 || code === 30005) {
          moveLocked.value = true;
          moveMessage.value = '请关闭后刷新列表核对结果和权限，再重新选择。';
        }
      }
    } finally {
      editor.busy.value = false;
      if (committed && current()) {
        const next = refreshed ? actions.capture(permitted) : undefined;
        const previous = new Map(action.items.map((row) => [row.id, row.version]));
        const complete = next && previous.size === next.items.length && editor.rows().every((row) =>
          previous.has(row.id) && Number.isSafeInteger(row.version) && row.version >= previous.get(row.id)! && editor.parent(row) === id
        );
        if (next && complete) {
          selection.value = next;
          moveMessage.value = '已保存，可选择其他目标继续修改。';
        } else {
          moveLocked.value = true;
          moveMessage.value = '已保存，当前列表无法核对全部原记录。请关闭后在目标位置查看。';
        }
        message.success('已保存 ' + action.items.length + ' 条');
      }
    }
  }

  return { moveModalOpen, moveTarget, moveMessage, moveLocked, moveCount, moveDisabled, openMoveModal, confirmMove };
}
