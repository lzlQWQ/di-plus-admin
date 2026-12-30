// 只有在页面明确请求定位时才查找已渲染的行，不给每一行额外绑定 ref 或事件。
const editor = 'input:not([type="checkbox"],[type="radio"],[type="hidden"],[type="file"],[type="button"],[type="submit"],[type="reset"]),textarea,select,[contenteditable="true"]';

function visible(element: HTMLElement) {
  return element.isConnected && element.getClientRects().length > 0 &&
    !element.closest('[hidden],[inert],[aria-hidden="true"]') && getComputedStyle(element).visibility === 'visible';
}

function firstEditor(root: HTMLElement, row: HTMLElement) {
  const candidates = root.matches(editor) || (root !== row && root.matches('button')) ? [root] : root.querySelectorAll<HTMLElement>(editor);
  return Array.from(candidates).find(control => {
    if (control.closest('tr[data-row-key]') !== row || control.closest('.ant-table-selection-column,.ant-select-disabled,[aria-disabled="true"]')) return false;
    // Ant Select 在不支持搜索时也用 readonly input 接收焦点。
    if (control.matches(':disabled,[aria-readonly="true"],[readonly]:not(.ant-select-selection-search-input)')) return false;
    return visible(control);
  });
}

function needsScroll(element: HTMLElement, horizontal: boolean) {
  const rect = element.getBoundingClientRect();
  const viewport = element.ownerDocument.documentElement;
  if (rect.top < 0 || rect.bottom > viewport.clientHeight || (horizontal && (rect.left < 0 || rect.right > viewport.clientWidth))) return true;
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    const vertical = parent.scrollHeight > parent.clientHeight;
    const lateral = horizontal && parent.scrollWidth > parent.clientWidth;
    if (!vertical && !lateral) continue;
    const css = getComputedStyle(parent);
    const bounds = parent.getBoundingClientRect();
    const top = bounds.top + parent.clientTop;
    const left = bounds.left + parent.clientLeft;
    if (vertical && css.overflowY !== 'visible' && (rect.top < top || rect.bottom > top + parent.clientHeight)) return true;
    if (lateral && css.overflowX !== 'visible' && (rect.left < left || rect.right > left + parent.clientWidth)) return true;
  }
  return false;
}

function reveal(row: HTMLElement, target: HTMLElement) {
  if (needsScroll(target, target !== row)) target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  // 浏览器判断“可见”时不会扣除左右固定列；只在表体内补足被遮住的距离。
  if (target === row || target.closest('.ant-table-cell-fix-left,.ant-table-cell-fix-right')) return;
  const body = row.closest<HTMLElement>('.ant-table-body,.ant-table-content');
  if (!body || body.scrollWidth <= body.clientWidth) return;
  const left = row.querySelector(':scope > .ant-table-cell-fix-left-last')?.getBoundingClientRect().right;
  const right = row.querySelector(':scope > .ant-table-cell-fix-right-first')?.getBoundingClientRect().left;
  const rect = target.getBoundingClientRect();
  if (left != null && rect.left < left) body.scrollLeft += rect.left - left - 8;
  else if (right != null && rect.right > right) body.scrollLeft += rect.right - right + 8;
}

export function focusTableRow(table: HTMLElement | undefined, key: string | number, field?: string, focus = true) {
  if (!table?.querySelectorAll || key == null) return false;
  // 原值比较，兼容超长编号和带引号等特殊字符的草稿键。展开行中的子表可能使用相同的行键。
  const row = Array.from(table.querySelectorAll<HTMLElement>('tr[data-row-key]')).find(item =>
    item.dataset.rowKey === String(key) && item.closest('.ant-table-wrapper') === table && visible(item));
  if (!row) return false;
  const cell = field ? Array.from(row.querySelectorAll<HTMLElement>('[data-field],[data-material-field]')).find(item =>
    (item.dataset.field === field || item.dataset.materialField === field) && item.closest('tr[data-row-key]') === row && visible(item)) : undefined;
  const control = focus ? (cell && firstEditor(cell, row)) ?? firstEditor(row, row) : undefined;
  reveal(row, control?.closest<HTMLElement>('.ant-select-selector') ?? control ?? cell ?? row);
  control?.focus({ preventScroll: true });
  return true;
}
