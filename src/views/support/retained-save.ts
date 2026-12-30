import { computed, nextTick, onScopeDispose, ref, watch, type Ref } from 'vue';
import { message } from 'ant-design-vue';
import { Loading } from '/@/components/framework/loading';
import { errorReporter } from '/@/lib/error-reporter';
import { captureSession, getSessionGeneration, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
import type { Id } from '/@/types/id';

interface SavePanel {
  dirty?: boolean;
  resetChanges?: () => void;
  captureScroll?: () => () => Promise<void>;
}

interface RetainedForm<T extends { id: Id }> {
  visible: Ref<boolean>;
  panel: () => SavePanel | undefined;
  id: () => Id | undefined;
  setId: (id: Id) => void;
  permissions: () => string;
  canWrite: () => boolean;
  canRead: () => boolean;
  clear: () => void;
  validate: () => Promise<void>;
  write: () => Promise<unknown>;
  read: (id: Id) => Promise<T | undefined>;
  apply: (row: T) => void;
  refresh: (id?: Id, row?: T) => void;
}

// 日志、帮助目录和文档均由新增返回主键，编辑使用当前主键，绝不从列表顺序推断目标。
export function useRetainedSave<T extends { id: Id }>(options: RetainedForm<T>) {
  const submitting = ref(false);
  const notice = ref('');
  const saved = ref(false);
  const writable = computed(() => !notice.value && options.canWrite());
  let sequence = 0;
  let confirmed = false;

  watch(options.visible, () => {
    sequence++;
    notice.value = '';
    confirmed = false;
    saved.value = false;
  }, { flush: 'sync' });
  onScopeDispose(() => { sequence++; });

  watch([getSessionGeneration, options.permissions], () => {
    if (!options.visible.value) return;
    sequence++;
    options.clear();
    saved.value = confirmed;
    notice.value = (confirmed ? '已保存。' : '') + '登录状态或权限已变化，请关闭后重新打开核对。';
  }, { flush: 'sync' });

  async function submitOnce() {
    const originalId = options.id();
    const panel = options.panel();
    if (!options.visible.value || submitting.value || !writable.value || (originalId && panel?.dirty === false)) return false;
    const session = captureSession();
    const ticket = ++sequence;
    const current = () => ticket === sequence && options.visible.value && isCurrentSession(session);
    const restore = panel?.captureScroll?.();
    submitting.value = true;
    let writing = false;
    confirmed = false;
    let id = originalId;
    try {
      try {
        await options.validate();
      } catch {
        if (current()) message.error('请核对表单填写内容');
        return false;
      }
      if (!current() || !writable.value || options.id() !== originalId) return false;
      Loading.show();
      writing = true;
      const result = await options.write();
      if (result === false || !current() || options.id() !== originalId) return false;
      confirmed = true;
      if (!id && typeof result === 'string' && /^[1-9]\d{0,18}$/.test(result)) id = result;
      if (id) options.setId(id);
      const row = id && options.canRead() ? await options.read(id) : undefined;
      if (!current() || options.id() !== id) return false;
      if (!id || !row || row.id !== id || !options.canRead()) {
        if (!options.canRead()) options.clear();
        notice.value = '已保存，未能获取最新详情，请关闭后从列表重新打开。';
        options.refresh(id);
        return false;
      }
      options.apply(row);
      await nextTick();
      if (!current() || options.id() !== id) return false;
      panel?.resetChanges?.();
      options.refresh(id, row);
      message.success('保存成功');
      return true;
    } catch (error) {
      if (!current()) return false;
      const { code } = readSaveFailure(error);
      if (code === 30005) options.clear();
      if (confirmed) {
        notice.value = '已保存，未能获取最新详情，请关闭后从列表重新打开。';
        options.refresh(id);
      } else if (!code || code === 30004 || code === 30038 || code === 30005 || code === 30002) {
        notice.value = code === 30004 ? '已拦截重复提交，请等待上次保存完成后重新打开核对。'
          : code ? '数据或权限已变化，请关闭后重新打开核对。' : '请求结果未知，请先核对列表，避免重复提交。';
      }
      errorReporter.captureError(error);
      return false;
    } finally {
      if (writing) Loading.hide();
      if (current()) {
        saved.value = confirmed && !!notice.value;
        if (saved.value) message.warning(notice.value);
        confirmed = false;
      }
      submitting.value = false;
      if (current()) {
        await nextTick();
        if (current()) await restore?.();
      }
    }
  }
  return { submitting, notice, saved, writable, submitOnce };
}
