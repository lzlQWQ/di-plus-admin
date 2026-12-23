import { draftValue } from '/@/components/framework/record-panel/draft-value';
import { computed, nextTick, ref, type Ref } from 'vue';

export function usePanelDraft(form: object, visible: Ref<boolean>, busy: Ref<boolean>) {
  const panel = ref<{ requestClose(): Promise<boolean>; resetChanges?(): void }>();
  const saved = ref('');
  const blocked = ref(false);
  function markSaved() {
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
  return { panel, blocked, dirty, markSaved, requestClose };
}
