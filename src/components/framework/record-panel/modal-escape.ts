// Ant 的下拉框可能在原生键盘事件到达弹窗之前已收起。捕获时仅标记当前按键，
// 等输入控件处理完成再阻止冒泡到外层弹窗，不接管控件自己的键盘操作。
export function bindModalEscape(doc: Document) {
  const handled = new WeakSet<KeyboardEvent>();
  const bound = new WeakSet<HTMLElement>();
  const controller = new AbortController();
  const { signal } = controller;
  function contain(event: KeyboardEvent) {
    if (handled.has(event)) event.stopPropagation();
  }
  function capture(event: KeyboardEvent) {
    if (event.key !== 'Escape' || !(event.target instanceof Element)) return;
    const target = event.target;
    const modal = target.closest<HTMLElement>('.ant-modal-content');
    if (!modal) return;
    const select = target.closest('.ant-select');
    const expanded = select && (select.classList.contains('ant-select-open') || target.getAttribute('aria-expanded') === 'true');
    if (!expanded && !event.isComposing && event.keyCode !== 229 && !event.repeat) return;
    if (expanded && select.classList.contains('ant-select-auto-complete')) event.preventDefault();
    handled.add(event);
    if (!bound.has(modal)) {
      modal.addEventListener('keydown', contain, { signal });
      bound.add(modal);
    }
  }
  doc.addEventListener('keydown', capture, { capture: true, signal });
  return () => controller.abort();
}
