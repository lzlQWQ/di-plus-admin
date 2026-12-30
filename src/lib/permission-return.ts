import './permission-return.css';

const pending = '正在核对最新权限';
const retry = '暂时无法核对权限，连接恢复后会自动重试';
const changed = '登录状态已变化，请刷新页面';
const capture = { capture: true };

// 隐藏当下就隔离正文和所有 body 级浮层，不销毁 Vue 组件，也不保管业务数据。
export function createPermissionReturn() {
  let dialog: HTMLDialogElement | undefined;
  let status: HTMLElement | undefined;
  let previousFocus: HTMLElement | undefined;

  // 截在 document 捕获监听之前，避免穿透关闭预览图或底层详情。
  function preventEscape(event: KeyboardEvent) {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
  }

  function cover() {
    if (dialog) return;
    const root = document.documentElement;
    root.setAttribute('data-di-return', '');
    dialog = document.createElement('dialog');
    dialog.setAttribute('data-di-return-notice', '');
    dialog.setAttribute('aria-label', '权限检查');
    dialog.addEventListener('cancel', (event) => event.preventDefault());
    window.addEventListener('keydown', preventEscape, capture);
    status = document.createElement('span');
    status.setAttribute('role', 'status');
    status.textContent = pending;
    dialog.append(status);
    document.body.append(dialog);
    // 原生模态层临时隔离焦点，不改写各面板自行维护的 inert 或 aria-hidden。
    try {
      dialog.showModal();
    } catch {
      // 内嵌浏览器可能没有原生模态框，文档进入缓存时调用也可能被拒绝。
      // 仍要同步隔离正文，避免抛错中断返回后的权限检查。
      previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
      root.setAttribute('data-di-return-fallback', '');
      dialog.setAttribute('open', '');
      dialog.setAttribute('role', 'dialog');
      dialog.setAttribute('aria-modal', 'true');
      dialog.tabIndex = -1;
      dialog.focus({ preventScroll: true });
    }
  }

  function release() {
    if (!dialog) return;
    const root = document.documentElement;
    const fallback = root.hasAttribute('data-di-return-fallback');
    root.removeAttribute('data-di-return');
    root.removeAttribute('data-di-return-fallback');
    window.removeEventListener('keydown', preventEscape, capture);
    if (!fallback) dialog.close();
    dialog.remove();
    dialog = undefined;
    status = undefined;
    const target = previousFocus;
    previousFocus = undefined;
    if (target?.isConnected && !document.hidden) target.focus({ preventScroll: true });
  }

  function update(state: 'pending' | 'retry' | 'changed') {
    if (status) status.textContent = state === 'changed' ? changed : state === 'retry' ? retry : pending;
  }

  return { cover, release, update };
}
