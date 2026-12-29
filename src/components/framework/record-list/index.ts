import { computed, getCurrentInstance, getCurrentScope, onDeactivated, onScopeDispose, ref, shallowReactive, shallowRef, watch } from 'vue';
import { Modal, message, theme } from 'ant-design-vue';
import { captureSession, isCurrentSession } from '/@/lib/session-response';
import { provideHeaderFilters } from './header-filters';

type Key = string | number;
interface Options<T> {
  key?: (row: T) => Key;
  disabled?: () => boolean;
  open?: (row: T) => unknown;
  isOpen?: () => boolean;
  beforeLeave?: (next: T) => boolean | Promise<boolean>;
}

export interface RecordNavigation {
  position?: string;
  previous?: () => void;
  next?: () => void;
}

function confirmAction(title: string, content: string, okText: string, okType: 'primary' | 'danger') {
  return new Promise<boolean>((resolve) => {
    Modal.confirm({
      title,
      content,
      okText,
      cancelText: '取消',
      okType,
      onOk: () => {
        resolve(true);
      },
      onCancel: () => {
        resolve(false);
      },
      afterClose: () => resolve(false),
    });
  });
}

export async function runRecordBatch<T>(options: {
  action: string;
  rows: readonly T[];
  label: (row: T) => unknown;
  execute: (row: T) => Promise<unknown>;
  refresh: () => unknown;
  busy: { value: boolean };
  notice?: string;
  okType?: 'primary' | 'danger';
  /** 页面关闭或重新初始化后，旧批次不得继续执行、提示或释放新操作的锁。 */
  isCurrent?: () => boolean;
  onStop?: (error: unknown, completed: number) => void;
}) {
  const { action, busy, label } = options;
  const rows = [...options.rows];
  if (!rows.length || busy.value) return;
  const session = captureSession();
  const active = () => isCurrentSession(session) && options.isCurrent?.() !== false;
  busy.value = true;
  try {
    const names = rows.slice(0, 5).map(label).join('、');
    const content = names + (rows.length > 5 ? ' 等' : '') + (options.notice ? '。' + options.notice : '');
    if (!(await confirmAction('确认' + action + ' ' + rows.length + ' 条记录？', content, action, options.okType ?? 'danger'))) return;
    let completed = 0;
    try {
      for (const row of rows) {
        if (!active()) return;
        await options.execute(row);
        completed++;
      }
      if (active()) message.success('已' + action + ' ' + completed + ' 条');
    } catch (error) {
      if (active()) {
        if (options.onStop) options.onStop(error, completed);
        else message.error(
          action +
            '中止，已确认成功 ' +
            completed +
            ' 条，请核对「' +
            label(rows[completed]) +
            '」，剩余 ' +
            (rows.length - completed - 1) +
            ' 条未执行'
        );
      }
    }
    if (active()) {
      try {
        await options.refresh();
      } catch {
        if (active()) message.warning('列表刷新失败，请手动刷新核对结果');
      }
    }
  } finally {
    if (options.isCurrent?.() !== false) busy.value = false;
  }
}

export function useRecordList<T extends object>(records: () => readonly T[], options: Options<T> = {}) {
  provideHeaderFilters();
  const key = options.key ?? ((row: T) => (row as { id: Key }).id);
  const currentKey = shallowRef<Key>();
  const checked = shallowRef<Key[]>([]);
  const preview = ref(false);
  const switching = ref(false);
  const disabled = () => switching.value || !!options.disabled?.();
  const { token } = theme.useToken();
  const style = computed(() => ({
    '--record-surface': token.value.colorBgContainer,
    '--record-ink': token.value.colorTextBase,
    '--record-accent': token.value.colorPrimary,
  }));
  const rows = computed(() => {
    const result: T[] = [];
    const collect = (items: readonly T[]) => {
      for (const row of items) {
        result.push(row);
        const children = (row as { children?: T[] }).children;
        if (Array.isArray(children)) collect(children);
      }
    };
    collect(records());
    return result;
  });
  const current = computed(() => rows.value.find((row) => key(row) === currentKey.value));
  const selected = computed(() => {
    const keys = new Set(checked.value);
    return rows.value.filter((row) => keys.has(key(row)));
  });
  const targets = computed(() => (selected.value.length ? selected.value : current.value ? [current.value] : []));
  function clear() {
    checked.value = [];
  }
  watch(rows, () => {
    clear();
    if (!current.value) {
      currentKey.value = undefined;
      preview.value = false;
    }
  });
  const isOpen = () => options.isOpen?.() || preview.value;
  // 行内即时反馈。网络较慢时再显示文字，避免本地预览和快速请求闪动。
  const opening = shallowRef<Key>();
  let pending: { timer: ReturnType<typeof setTimeout>; close?: () => void } | undefined;
  function clearOpening() {
    if (!pending) return;
    clearTimeout(pending.timer);
    pending.close?.();
    pending = undefined;
    opening.value = undefined;
  }
  if (getCurrentScope()) onScopeDispose(clearOpening);
  if (getCurrentInstance()) onDeactivated(clearOpening);
  async function openTarget(target: T, id: Key) {
    if (!options.open) {
      preview.value = true;
      return;
    }
    clearOpening();
    opening.value = id;
    const task: NonNullable<typeof pending> = {
      timer: setTimeout(() => {
        if (pending !== task || options.isOpen?.()) return;
        task.close = message.loading('正在加载详情…', 0);
      }, 160),
    };
    pending = task;
    try {
      // 大表单同步挂载可能占满首帧，先让浏览器绘制选中行，再开始挂载。
      if (typeof requestAnimationFrame === 'function') {
        const session = captureSession();
        await new Promise<void>((resolve) => {
          const frame = requestAnimationFrame(() => {
            clearTimeout(timeout);
            setTimeout(resolve, 0);
          });
          const timeout = setTimeout(() => {
            cancelAnimationFrame(frame);
            resolve();
          }, 50);
        });
        if (task !== pending || disabled() || !isCurrentSession(session) || currentKey.value !== id || !current.value) return;
        target = current.value;
      }
      await options.open(target);
    } finally {
      if (pending === task) clearOpening();
    }
  }
  async function select(row: T | undefined, explicit = false) {
    if (!row || disabled()) return;
    if (current.value === row && !explicit) return;
    const show = explicit || isOpen();
    if (show && pending && opening.value === key(row)) return;
    if (options.beforeLeave && (show || current.value !== row)) {
      switching.value = true;
      try {
        if (!(await options.beforeLeave(row))) return;
      } finally {
        switching.value = false;
      }
    }
    // 保存可能触发重新分页并替换对象。只允许切到原目标对应的最新可见记录。
    const targetKey = key(row);
    const target = rows.value.find((entry) => key(entry) === targetKey);
    if (!target) return;
    currentKey.value = targetKey;
    if (show) await openTarget(target, targetKey);
  }
  const open = (row = current.value) => select(row, true);
  const navigation = computed<RecordNavigation>(() => {
    const index = current.value ? rows.value.indexOf(current.value) : -1;
    const neighbor = (offset: number) => {
      const row = rows.value[index + offset];
      return index >= 0 && row
        ? () => {
            void open(row);
          }
        : undefined;
    };
    return { position: index < 0 ? undefined : `${index + 1} / ${rows.value.length}`, previous: neighbor(-1), next: neighbor(1) };
  });
  function customRow(row: T, index = 0) {
    const active = current.value === row;
    function ignore(event: Event) {
      return (event.target as Element)?.closest?.(
        'a,button,input,textarea,select,label,[contenteditable=true],[role=button],.ant-select,.ant-switch,.ant-table-selection-column,.ant-table-row-expand-icon'
      );
    }
    return {
      class: ['record-row', { 'record-row-even': index % 2 === 1 }],
      style: style.value,
      'aria-current': active || undefined,
      'aria-busy': (opening.value !== undefined && opening.value === key(row)) || undefined,
      tabindex: active || (!current.value && index === 0) ? 0 : -1,
      onClick(event: MouseEvent) {
        if (!ignore(event) && event.detail < 2) void select(row);
      },
      onDblclick(event: MouseEvent) {
        if (!ignore(event) && !(isOpen() && active)) void open(row);
      },
      onKeydown(event: KeyboardEvent) {
        if (event.target !== event.currentTarget || disabled()) return;
        if (event.key === 'Enter') {
          event.preventDefault();
          void open(row);
        } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          const node = event.currentTarget as HTMLElement;
          const all = Array.from(node.parentElement!.querySelectorAll<HTMLElement>(':scope > tr.record-row')).filter((el) => el.offsetHeight);
          const next = all[all.indexOf(node) + (event.key === 'ArrowDown' ? 1 : -1)];
          next?.focus();
          next?.click();
        }
      },
    };
  }
  const rowSelection = computed(() => ({
    selectedRowKeys: checked.value,
    checkStrictly: true,
    getCheckboxProps: () => ({ disabled: disabled() }),
    onChange(keys: Key[]) {
      if (!disabled()) checked.value = keys;
    },
  }));
  return shallowReactive({
    get table() {
      return { customRow, rowSelection: rowSelection.value };
    },
    get current() {
      return current.value;
    },
    get selected() {
      return selected.value;
    },
    get targets() {
      return targets.value;
    },
    get single() {
      return targets.value.length === 1 ? targets.value[0] : undefined;
    },
    get navigation() {
      return navigation.value;
    },
    get previewOpen() {
      return preview.value;
    },
    closePreview() {
      preview.value = false;
    },
    locate(id: Key | undefined) {
      currentKey.value = id;
    },
    customRow,
    clear,
    open,
  });
}
