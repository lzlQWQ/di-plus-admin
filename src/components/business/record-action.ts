import { Modal } from 'ant-design-vue';
import { onScopeDispose, watch } from 'vue';
import { captureSession, isCurrentSession } from '/@/lib/session-response';
import type { Id } from '/@/types/id';

type Target = { id: Id; version: number };
type Targets = () => readonly Target[];
type Confirmation = Omit<Parameters<typeof Modal.confirm>[0], 'onOk'> & { onOk: () => unknown };

/** 档案整批接口只接收原选区的主键和版本。对话框、离开编辑器都可能跨越一次刷新或授权变化。 */
export function useRecordAction(options: {
  targets: Targets;
  blocked: () => boolean;
  leave?: () => boolean | Promise<boolean>;
}) {
  let active = true;
  let closingEditor = false;
  let dismiss: (() => void) | undefined;
  onScopeDispose(() => {
    active = false;
    dismiss?.();
  });

  function capture(allowed: () => boolean, targets = options.targets) {
    const session = captureSession();
    const items = targets().map(({ id, version }) => ({ id, version }));
    function check(leaving = false) {
      if (!active || !isCurrentSession(session) || (!leaving && options.blocked()) || !allowed()) return false;
      const current = targets();
      return items.length === current.length &&
        items.every(({ id, version }, i) => id === current[i].id && version === current[i].version);
    }
    const valid = () => check();
    if (!items.length || !valid()) return;

    async function prepare() {
      if (closingEditor || !valid()) return false;
      closingEditor = true;
      try {
        if (options.leave && !(await options.leave())) return false;
        return valid();
      } finally {
        closingEditor = false;
      }
    }

    function confirm(config: Confirmation) {
      if (dismiss || !valid()) return;
      let submitted = false;
      let writing = false;
      let closed = false;
      function close() {
        if (closed) return;
        closed = true;
        stop();
        if (dismiss === destroy) dismiss = undefined;
      }
      function destroy() {
        close();
        dialog?.destroy?.();
      }
      // 切换账号、撤权或更换选区时一并撤下弹窗中的原档案名称。
      const stop = watch(
        () => writing ? isCurrentSession(session) : check(submitted && closingEditor),
        (ok) => { if (!ok) destroy(); },
        { flush: 'sync' }
      );
      dismiss = destroy;
      const dialog = Modal.confirm({
        ...config,
        onCancel: (...args) => {
          close();
          return config.onCancel?.(...args);
        },
        afterClose: () => {
          close();
          config.afterClose?.();
        },
        onOk: async () => {
          if (closed || submitted) return;
          submitted = true;
          try {
            if (!(await prepare()) || closed || !valid()) return;
            // 正常提交会开启页面忙状态并刷新选区，这时仍要在切换账号和卸载时销毁旧弹窗。
            writing = true;
            return await config.onOk();
          } catch (error) {
            if (!closed) destroy();
            throw error;
          } finally {
            close();
          }
        },
      });
    }
    return { items, session, valid, prepare, confirm };
  }
  return { capture };
}
