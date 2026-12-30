// 放大窗口后，只有首项、当前项与键盘焦点可以同时显示时才回到开头。
// 用同一坐标系量取可用宽度，排除“更多”和额外按钮占用的空间，也兼容页面缩放。
export function leadingTabOffset(view: HTMLElement, first: HTMLElement, active: HTMLElement) {
  const frame = view.getBoundingClientRect();
  const start = first.getBoundingClientRect().left;
  if (!frame.width || (!view.scrollLeft && start >= frame.left - 0.5)) return;
  const focused = view.ownerDocument.activeElement;
  let end = active.getBoundingClientRect().right;
  if (focused && view.contains(focused)) end = Math.max(end, focused.getBoundingClientRect().right);
  if (end - start > frame.width) return;
  // 目录档案首项前有内边距。临界宽度只收回多余的滚动量，避免当前项右侧被“更多”盖住。
  return Math.max(0, Math.ceil(view.scrollLeft + ((end - frame.right) * view.clientWidth) / frame.width));
}

// Ant 用内部平移量同时维护导航条和“更多”列表。沿用页签原有的定位事件，
// 不覆盖 transform、不切换页签，也不调用 focus() 抢走正文输入框的焦点。
export function restoreLeadingTabs(panel: HTMLElement) {
  const horizontal = ':is(.ant-tabs-top, .ant-tabs-bottom):not(.ant-tabs-rtl) > .ant-tabs-nav > .ant-tabs-nav-wrap-ping-left';
  panel.querySelectorAll<HTMLElement>(horizontal).forEach((view) => {
    const first = view.querySelector<HTMLElement>(':scope > .ant-tabs-nav-list > .ant-tabs-tab');
    const active = view.querySelector<HTMLElement>(':scope > .ant-tabs-nav-list > .ant-tabs-tab-active');
    if (first && active && leadingTabOffset(view, first, active) === 0) {
      first.querySelector<HTMLElement>(':scope > [role="tab"]')?.dispatchEvent(new FocusEvent('focus'));
    }
  });
}
