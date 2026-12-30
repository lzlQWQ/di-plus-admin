import { draftValue } from '/@/components/framework/record-panel/draft-value';
import { message } from 'ant-design-vue';
import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
import { computed, nextTick, onBeforeUnmount, ref, type Ref } from 'vue';

export function usePanelDraft(form: object, visible: Ref<boolean>, busy: Ref<boolean>) {
  const panel = ref<{ requestClose(): Promise<boolean>; resetChanges?(): void; captureScroll?(): () => Promise<void> }>();
  let active = true;
  let turn = 0;
  onBeforeUnmount(() => { active = false; ++turn; });
  const saved = ref('');
  const blocked = ref(false);
  function markSaved() {
    ++turn;
    savedNotice.value = '';
    blocked.value = false;
    saved.value = draftValue(form);
    if (visible.value) panel.value?.resetChanges?.();
  }
  const dirty = computed(() => saved.value !== draftValue(form));
  // 等待原窗口完全关闭，避免新行沿用上一行的校验状态及变更基准。
  async function requestClose() {
    if (busy.value) return false;
    if (!visible.value) return true;
    if (!(await panel.value?.requestClose())) return false;
    await nextTick();
    return !visible.value;
  }
  const savedNotice = ref('');
  // 保存已提交时先禁止再次写入，再按服务端主键读取。查不到记录也不能退回可提交的新建状态。
  function beginSave() {
    const restore = panel.value?.captureScroll?.();
    const snapshot = captureSession();
    const seq = ++turn;
    const current = () => active && visible.value && turn === seq && isCurrentSession(snapshot);
    async function accept<T>(read: () => Promise<T | undefined>, apply: (row: T) => void, allowed: () => boolean) {
      if (!current()) return false;
      let row: T | undefined;
      try {
        if (allowed()) row = await read();
      } catch {
        // GET 的错误已由公共请求层处理。已成功的写请求绝不能进入重提分支。
      }
      if (!current()) return false;
      const usable = row != null && allowed();
      if (row != null && usable) apply(row);
      await nextTick();
      if (!current()) return false;
      markSaved();
      if (!usable) {
        blocked.value = true;
        savedNotice.value = '已保存，无法读取最新记录。请关闭后从列表核对。';
        message.warning(savedNotice.value);
      }
      await restore?.();
      return usable;
    }
    return { current, accept };
  }
  function guardFailure(error: unknown) {
    const { code } = readSaveFailure(error);
    if (code == null || [30004, 30038, 30039, 30002, 30005].includes(code)) blocked.value = true;
  }
  return { beginSave, guardFailure, savedNotice, panel, blocked, dirty, markSaved, requestClose };
}
