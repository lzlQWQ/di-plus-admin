import { onDeactivated, onScopeDispose, shallowRef, watchEffect } from 'vue';
import { Modal, message } from 'ant-design-vue';
import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
import { errorReporter } from '/@/lib/error-reporter';

// 缓存清除、删除消息和批量解锁都只发一次请求。必须核对原行对象，刷新后同键的记录不能沿用旧确认。
export function useSelectionConfirmation() {
  const pending = shallowRef<{ valid: () => boolean; destroy: () => void }>();
  function close() {
    const modal = pending.value;
    pending.value = undefined;
    modal?.destroy();
  }
  onScopeDispose(close);
  onDeactivated(close);
  watchEffect(() => {
    if (pending.value && !pending.value.valid()) close();
  });

  return (options: {
    title: string;
    okText: string;
    success: string;
    current: () => boolean;
    execute: () => Promise<unknown>;
    refresh: () => Promise<unknown>;
  }) => {
    if (pending.value || !options.current()) return;
    const session = captureSession();
    const valid = () => isCurrentSession(session) && options.current();
    const active = () => pending.value?.valid === valid && valid();
    const clear = () => {
      if (pending.value?.valid === valid) pending.value = undefined;
    };
    let submitted = false;
    const modal = Modal.confirm({
      title: options.title,
      okType: 'danger',
      okText: options.okText,
      cancelText: '取消',
      onCancel: clear,
      afterClose: clear,
      async onOk() {
        if (submitted || !active()) return;
        submitted = true;
        try {
          await options.execute();
          if (!active()) return;
          message.success(options.success);
          await options.refresh();
        } catch (error) {
          if (active() && !isStaleSessionError(error)) errorReporter.captureError(error);
        }
      },
    });
    pending.value = { valid, destroy: modal.destroy };
  };
}
