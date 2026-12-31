import { computed, getCurrentInstance, getCurrentScope, nextTick, onDeactivated, onScopeDispose, ref, shallowReactive, shallowRef, watch } from 'vue';
import { Modal, message, theme } from 'ant-design-vue';
import { captureSession, isCurrentSession } from '/@/lib/session-response';
import { provideHeaderFilters } from './header-filters';

type Key = string | number;
export interface RecordTableHandle {
  readonly hasQuery: boolean;
  readonly allColumnsHidden: boolean;
  reset(): void;
  captureScroll?(): () => Promise<void>;
  focusRow(key: Key, field?: string, focus?: boolean): Promise<boolean>;
}
export type RecordView = (owner: symbol, items?: readonly object[]) => void;

function flattenRows<T extends object>(items: readonly T[]) {
  const result: T[] = [];
  const collect = (rows: readonly T[]) => {
    for (const row of rows) {
      result.push(row);
      const children = (row as { children?: T[] }).children;
      if (Array.isArray(children)) collect(children);
    }
  };
  collect(items);
  return result;
}

interface Options<T> {
  key?: (row: T) => Key;
  disabled?: () => boolean;
  open?: (row: T) => unknown;
  isOpen?: () => boolean;
  beforeLeave?: (next: T) => boolean | Promise<boolean>;
}

export interface RecordNavigation {
  position?: string;
  recordKey?: Key;
  readonly destination?: string;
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
  const sourceRows = computed(() => flattenRows(records()));
  // 本地表头筛选会生成树节点副本。仅接收键和显示次序，操作与详情始终使用调用方当前的原始记录。
  const views = shallowReactive(new Map<symbol, Key[]>());
  const recordView: RecordView = (owner, items) => {
    if (!items) {
      views.delete(owner);
      return;
    }
    const order = flattenRows(items as readonly T[]).map(key);
    const prior = views.get(owner);
    if (prior && prior.length === order.length && prior.every((id, i) => id === order[i])) return;
    views.set(owner, order);
  };
  const orders = computed(() => [...views.values()]);
  const rows = computed(() => {
    let result = sourceRows.value;
    for (const order of orders.value) {
      const available = new Map(result.map((row) => [key(row), row]));
      result = [];
      for (const id of order) {
        const row = available.get(id);
        if (id != null && row) result.push(row);
      }
    }
    return result;
  });
  const current = computed(() => currentKey.value == null ? undefined : rows.value.find((row) => key(row) === currentKey.value));
  const isCurrent = (row: T) => !!current.value && currentKey.value === key(row);
  const selected = computed(() => {
    const keys = new Set(checked.value);
    return rows.value.filter((row) => keys.has(key(row)));
  });
  const targets = computed(() => (selected.value.length ? selected.value : current.value ? [current.value] : []));
  let saveSequence = 0;
  let interaction = 0;
  function clearChecks() {
    if (checked.value.length) checked.value = [];
  }
  function clear() {
    interaction++;
    clearChecks();
  }
  // 只在保存回填时按主键恢复。普通查询、换页与权限变化沿用清除勾选的规则。
  async function refreshAfterSave<R>(refresh: () => R, id?: Key | null): Promise<Awaited<R>> {
    const seq = ++saveSequence;
    const session = captureSession();
    const selectedKeys = [...checked.value];
    const activeKey = id ?? currentKey.value;
    const before = interaction;
    const result = await refresh();
    await nextTick();
    // 请求期间切换账号、主动点选其他行或后一轮保存已经开始，均不能由旧请求夺回操作目标。
    if (seq !== saveSequence || before !== interaction || !isCurrentSession(session) || result === false) return result;
    const allowed = new Set(rows.value.map(key));
    checked.value = selectedKeys.filter((k) => allowed.has(k));
    currentKey.value = activeKey != null && allowed.has(activeKey) ? activeKey : undefined;
    return result;
  }
  function visibleSelection(keys: Key[]) {
    if (!keys.length || !views.size) return keys;
    const allowed = new Set(rows.value.map(key));
    return keys.filter((id) => allowed.has(id));
  }
  // 有些页面把 rows-change 回传的同一批对象用作列表来源。仅在本地查排引起的回写中保留原对象的勾选。
  // 换页或重新加载数据仍旧清空，返回了同键的新版本也不沿用勾选。
  watch([sourceRows, orders], ([next, scope], [old, before]) => {
    if (next === old || !checked.value.length) return;
    if (scope === before) return clearChecks();
    const previous = new Set(old);
    const retained = new Set(next.filter((row) => previous.has(row)).map(key));
    checked.value = checked.value.filter((id) => retained.has(id));
  }, { flush: 'post' });
  watch(rows, () => {
    const next = visibleSelection(checked.value);
    if (next.length !== checked.value.length) checked.value = next;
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
  function stopPending() {
    saveSequence++;
    clearOpening();
  }
  if (getCurrentScope()) onScopeDispose(stopPending);
  if (getCurrentInstance()) onDeactivated(stopPending);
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
  let destination: string | undefined;
  async function select(row: T | undefined, explicit = false, intent = '切换') {
    if (!row || disabled()) return;
    const targetKey = key(row);
    if (targetKey == null) return;
    let target = rows.value.find((entry) => key(entry) === targetKey);
    // 旧表体事件可能晚于筛选、收起节点或隐藏列。不可见的行也不能触发离开当前编辑器。
    if (!target) return;
    if (isCurrent(row) && !explicit) return;
    interaction++;
    const show = explicit || isOpen();
    if (show && pending && opening.value === targetKey) return;
    if (options.beforeLeave && (show || !isCurrent(row))) {
      destination = intent;
      switching.value = true;
      try {
        if (!(await options.beforeLeave(target))) return;
      } finally {
        destination = undefined;
        switching.value = false;
      }
      // 保存可能触发重新分页并替换对象。只允许切到原目标对应的最新可见记录。
      target = rows.value.find((entry) => key(entry) === targetKey);
      if (!target) return;
    }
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
            void select(row, true, offset < 0 ? '上一条' : '下一条');
          }
        : undefined;
    };
    return {
      get destination() { return destination; },
      position: index < 0 ? undefined : `${index + 1} / ${rows.value.length}`,
      recordKey: currentKey.value,
      previous: neighbor(-1),
      next: neighbor(1),
    };
  });
  function customRow(row: T, index = 0) {
    const active = isCurrent(row);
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
        if (!ignore(event) && !(isOpen() && isCurrent(row))) void open(row);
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
    getCheckboxProps: (row: T) => ({ disabled: disabled() || key(row) == null }),
    onChange(keys: Key[]) {
      if (!disabled()) {
        interaction++;
        checked.value = visibleSelection(keys.filter((id) => id != null));
      }
    },
  }));
  return shallowReactive({
    get table() {
      return { customRow, rowSelection: rowSelection.value, recordView };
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
      interaction++;
      currentKey.value = id;
    },
    customRow,
    refreshAfterSave,
    clear,
    open,
  });
}
