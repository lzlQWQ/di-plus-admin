import { computed, ref } from 'vue';
import { message } from 'ant-design-vue';

// 选择器、开关和树控件不一定触发原生 input/change。以填充后的值为基准，撤销更改后不再提示。
export function usePanelDraft(form: object) {
  const saved = ref('');
  const markSaved = () => { saved.value = JSON.stringify(form); };
  const dirty = computed(() => saved.value !== JSON.stringify(form));
  function canReplace(open: boolean, busy: boolean) {
    if (busy) return false;
    if (!open || !dirty.value) return true;
    message.warning('请先保存或关闭当前编辑窗口');
    return false;
  }
  return { dirty, markSaved, canReplace };
}
