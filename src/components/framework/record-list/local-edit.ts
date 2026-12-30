import { mergeProps, nextTick, onDeactivated, onScopeDispose, shallowRef, toRaw } from 'vue';
import { displayValue, type HeaderQuery } from './header-query';

type Edit = { row: object; values: Map<string, unknown>; line: HTMLElement; input: HTMLElement };
type CustomRow = (row: object, index: number) => Record<string, unknown>;

function editable(input: HTMLElement, line: HTMLElement) {
  return input?.matches?.('input,textarea,select,[contenteditable="true"],[role="combobox"],[role="spinbutton"]') &&
    input.closest('tr[data-row-key]') === line &&
    !input.matches(':disabled,[readonly]:not(.ant-select-selection-search-input)') &&
    !input.closest('.ant-table-selection-column,.ant-select-disabled,[aria-disabled="true"],[aria-readonly="true"],[hidden],[inert]');
}

// 只关联控件自己指向的浮层，不能把其他表格或无关弹窗当成这一行的一部分。
function ownedPopup(input: HTMLElement, next: HTMLElement | null) {
  const popup = next?.closest?.<HTMLElement>('.ant-select-dropdown,.ant-picker-dropdown,.ant-cascader-dropdown') ??
    next?.closest?.<HTMLElement>('[role="dialog"],[role="listbox"]');
  if (!popup) return;
  const id = input.getAttribute('aria-controls') || input.getAttribute('aria-owns');
  const owned = id && input.ownerDocument.getElementById(id);
  if (owned && popup.contains(owned)) return popup;
}

export function useLocalEdit(query: HeaderQuery, read: (row: object, field: string) => unknown) {
  // 树表筛选会浅拷贝父行。按源对象识别编辑会话，同键换单或刷新不能继承上一份数据。
  const sources = new WeakMap<object, object>();
  const source = (row: object) => toRaw(sources.get(toRaw(row)) ?? row);
  const edit = shallowRef<Edit>();
  let stop: (() => void) | undefined;
  function finish() {
    stop?.();
    stop = undefined;
    edit.value = undefined;
  }
  onDeactivated(finish);
  onScopeDispose(finish);

  function observe(active: Edit, popup?: HTMLElement) {
    stop?.();
    // 权限切换或组件卸载可能直接移除控件，不一定触发 focusout。仅观察正在编辑的一行。
    const observer = typeof MutationObserver === 'undefined' ? undefined : new MutationObserver(() => {
      if (edit.value !== active) return;
      if (!active.input.isConnected || !editable(active.input, active.line) ||
          (popup && (!popup.isConnected || !popup.getClientRects().length))) finish();
    });
    observer?.observe(active.line, { childList: true, subtree: true, attributeFilter: ['disabled', 'readonly', 'aria-disabled', 'aria-readonly', 'hidden'] });
    if (active.line.parentElement) observer?.observe(active.line.parentElement, { childList: true });
    if (popup) {
      observer?.observe(popup, { attributeFilter: ['class', 'style', 'hidden'] });
      if (popup.parentElement) observer?.observe(popup.parentElement, { childList: true });
      popup.addEventListener('focusout', leave, true);
    }
    stop = () => {
      observer?.disconnect();
      popup?.removeEventListener('focusout', leave, true);
    };
  }
  function leave(event: FocusEvent) {
    const active = edit.value;
    if (!active) return;
    // Tab、回车换格与 Ant 下拉可能在同一事件循环内移交焦点。待输入框内部更新结束再重新查排。
    const next = event.relatedTarget as HTMLElement | null;
    void nextTick(() => {
      if (edit.value !== active) return;
      const target = next ?? active.input.ownerDocument?.activeElement as HTMLElement | null;
      if (target && editable(target, active.line)) return;
      const popup = ownedPopup(active.input, target);
      if (popup) observe(active, popup);
      else finish();
    });
  }
  function begin(row: object, event: FocusEvent) {
    const input = event.target as HTMLElement;
    const line = event.currentTarget as HTMLElement;
    if (!editable(input, line)) return;
    const original = source(row);
    const current = edit.value;
    let values = current?.row === original && current.line === line ? current.values : undefined;
    if (!values) {
      // 只取实际参与条件或比较的字段，动态列先取显示值。草稿、行对象和其他记录照常实时更新。
      const fields = new Set(query.headerFilters?.map(item => item.field));
      if (query.headerSort) fields.add(query.headerSort.field);
      if (!fields.size) return;
      values = new Map();
      for (const field of fields) {
        const value = read(row, field);
        values.set(field, value && typeof value === 'object' ? displayValue(value, field) : value);
      }
    }
    const active = { row: original, values, input, line };
    edit.value = active;
    observe(active);
  }
  function bind(row: object, index: number, customRow?: CustomRow) {
    return mergeProps(customRow?.(row, index) ?? {}, {
      onFocusinCapture: (event: FocusEvent) => begin(row, event),
      onFocusoutCapture: leave,
    });
  }
  function value(row: object, field: string) {
    const active = edit.value;
    if (active && active.row === source(row) && active.values.has(field)) return active.values.get(field);
    return read(row, field);
  }
  function checkRows(rows: readonly object[]) {
    const active = edit.value;
    if (!active) return;
    const includes = (items: readonly object[]): boolean => items.some(row => {
      if (source(row) === active.row) return true;
      const children = (row as { children?: object[] }).children;
      return Array.isArray(children) && includes(children);
    });
    if (!includes(rows)) finish();
  }
  return { sources, bind, value, checkRows, finish };
}
