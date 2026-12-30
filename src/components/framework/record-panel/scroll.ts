import { nextTick } from 'vue';

// 仅记录本编辑器内发生过滚动的区域。不保存表单值、文本或全局选择器。
const scrollContainers = '.record-panel-body,.ant-table-body,.ant-table-content,.ant-modal-body,.ant-drawer-body,.ant-tabs-content-holder,textarea';

// 同一层级发生重绘时，只有同类容器仍占原位置才允许恢复。换行、删行不能把滚动位置套到别的单元格。
function pathOf(root: HTMLElement, el: HTMLElement) {
  const steps: { index: number; tag: string; identity: string }[] = [];
  for (let at = el; at !== root; ) {
    const parent = at.parentElement;
    if (!parent) return;
    steps.unshift({ index: Array.prototype.indexOf.call(parent.children, at), tag: at.tagName, identity: identity(at) });
    at = parent;
  }
  return steps;
}

function identity(el: HTMLElement) {
  return el.dataset.rowKey ?? el.dataset.changeField ?? el.dataset.recordCell ?? el.classList.item(0) ?? '';
}

function replacement(root: HTMLElement, steps: ReturnType<typeof pathOf>) {
  if (!steps) return;
  let el = root;
  for (const step of steps) {
    const child = el.children.item(step.index);
    if (!(child instanceof HTMLElement) || child.tagName !== step.tag || identity(child) !== step.identity) return;
    el = child;
  }
  return el;
}

/** 保存前取当前滚动位置，全部回填完成后调用返回值。已离开窗口时不操作其他页面。 */
export function captureScroll(root?: HTMLElement | null, tracked: Iterable<HTMLElement> = []) {
  const nodes = root && typeof root.querySelectorAll === 'function'
    ? new Set([root, ...Array.from(root.querySelectorAll<HTMLElement>(scrollContainers)), ...tracked])
    : [];
  const offsets = [...nodes].flatMap((el) => {
    if (!root || (!el.scrollTop && !el.scrollLeft) || (el !== root && !root.contains(el))) return [];
    return [{ el, top: el.scrollTop, left: el.scrollLeft, path: pathOf(root, el) }];
  });
  return async () => {
    await nextTick();
    if (!root?.isConnected) return;
    for (const offset of offsets) {
      const el = root.contains(offset.el) ? offset.el : replacement(root, offset.path);
      if (!el) continue;
      if (el.scrollLeft !== offset.left) el.scrollLeft = offset.left;
      if (el.scrollTop !== offset.top) el.scrollTop = offset.top;
    }
  };
}
