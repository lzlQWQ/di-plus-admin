import { computed, onBeforeUnmount, ref, shallowRef } from 'vue';
import { message } from 'ant-design-vue';
import { useRecordList } from '/@/components/framework/record-list';
import { captureSession, isCurrentSession } from '/@/lib/session-response';

interface Options<T, Q> {
  title: string;
  key: (row: T) => string;
  version: (row: T) => unknown[];
  allowed: () => boolean;
  eligible: (row: T) => boolean;
  fetch: (query: Q) => Promise<{ list: T[]; total: number }>;
  validate?: (rows: T[]) => string | undefined;
  report?: (error: unknown) => void;
  preview?: boolean;
}

/** 仅用于有明确「已选」清单的来源选择器。普通列表的当前行、表头筛选和批量操作仍由 useRecordList 管理。 */
export function useSourceSelection<T extends object, Q extends { pageNum: number; pageSize: number }>(options: Options<T, Q>) {
  type Entry = { row: T; request: string };
  const { key, eligible, title } = options;
  const loading = ref(false);
  const appending = ref(false);
  const busy = computed(() => loading.value || appending.value);
  const failure = ref('');
  const total = ref(0);
  const page = shallowRef<T[]>([]);
  const chosen = shallowRef(new Map<string, Entry>());
  const count = computed(() => chosen.value.size);
  const selectedRows = computed(() => [...chosen.value.values()].map(({ row }) => row));
  const reviewing = ref(false);
  const rows = computed(() => reviewing.value ? selectedRows.value : page.value);
  const list = useRecordList(() => rows.value, { key, disabled: () => busy.value, open: options.preview ? undefined : () => {} });
  let request = '';
  let session: ReturnType<typeof captureSession> | undefined;
  let sequence = 0;
  const current = (token: number) => sequence === token && !!session && isCurrentSession(session) && options.allowed();

  function resetCurrent() {
    list.locate(undefined);
    list.closePreview();
  }
  function clear() {
    if (busy.value) return;
    resetCurrent();
    chosen.value = new Map();
    reviewing.value = false;
  }
  function reset() {
    ++sequence;
    session = undefined;
    request = failure.value = '';
    page.value = [];
    total.value = 0;
    loading.value = appending.value = false;
    clear();
  }
  onBeforeUnmount(reset);
  function review() {
    if (busy.value || !count.value) return;
    resetCurrent();
    reviewing.value = !reviewing.value;
  }
  const tableBinding = computed(() => ({
    ...list.table,
    rowSelection: {
      checkStrictly: true,
      selectedRowKeys: rows.value.filter((row) => chosen.value.has(key(row))).map(key),
      getCheckboxProps: (row: T) => ({
        disabled: busy.value || (!chosen.value.has(key(row)) && (!eligible(row) || !!options.validate?.([...selectedRows.value, row]))),
      }),
      onChange(keys: string[]) {
        if (busy.value || !current(sequence)) return;
        const checked = new Set(keys);
        const next = new Map(chosen.value);
        // 表格只拥有当前页的勾选。全选、反选和取消全选都不能抹掉其他页。
        for (const row of rows.value) {
          const id = key(row);
          if (!checked.has(id)) next.delete(id);
          else if (!next.has(id) && eligible(row)) next.set(id, { row, request });
        }
        const issue = options.validate?.([...next.values()].map(({ row }) => row));
        if (issue && [...next.keys()].some((id) => !chosen.value.has(id))) return message.warning(issue);
        resetCurrent();
        chosen.value = next;
        if (!next.size) reviewing.value = false;
      },
    },
  }));
  const targets = computed(() => {
    if (count.value) return [...chosen.value.values()];
    return list.current && eligible(list.current) && !options.validate?.([list.current]) ? [{ row: list.current, request }] : [];
  });
  const needsReview = computed(() => !reviewing.value && count.value > tableBinding.value.rowSelection.selectedRowKeys.length);
  function unchanged(before: T, after?: T) {
    return !!after && eligible(after) && JSON.stringify(options.version(before)) === JSON.stringify(options.version(after));
  }
  function discard(ids: Set<string>) {
    resetCurrent();
    chosen.value = new Map([...chosen.value].filter(([id]) => !ids.has(id)));
    if (!count.value) reviewing.value = false;
    message.warning(title + '已变化或不可访问，已移除失效选择，请刷新后重选');
  }
  async function load(query: Q, locatePage: (page: number) => void) {
    if (appending.value || reviewing.value || !options.allowed()) return;
    session ??= captureSession();
    const token = ++sequence;
    if (!current(token)) return;
    loading.value = true;
    failure.value = '';
    page.value = [];
    resetCurrent();
    // 保留实际请求，翻页后编辑关键字或表头条件不能改变既有勾选的复核范围。
    request = JSON.stringify(query);
    try {
      const data = await options.fetch(JSON.parse(request));
      if (!current(token)) return;
      total.value = data.total;
      const last = Math.max(1, Math.ceil(data.total / query.pageSize));
      if (query.pageNum > last) {
        locatePage(last);
        await load({ ...query, pageNum: last }, locatePage);
        return;
      }
      page.value = data.list;
      const stale = new Set<string>();
      for (const row of data.list) {
        const prior = chosen.value.get(key(row));
        if (prior && !unchanged(prior.row, row)) stale.add(key(row));
      }
      if (stale.size) discard(stale);
    } catch (error) {
      if (!current(token)) return;
      total.value = 0;
      failure.value = title + '读取失败，请刷新重试';
      options.report?.(error);
    } finally {
      if (token === sequence) loading.value = false;
    }
  }

  async function confirm(append: (rows: T[], active: () => boolean) => void | Promise<void>) {
    if (busy.value || !current(sequence) || !targets.value.length) return;
    if (needsReview.value) return review();
    const entries = targets.value;
    const token = ++sequence;
    const active = () => appending.value && current(token);
    appending.value = true;
    failure.value = '';
    try {
      // 只复查勾选来源页，限制并发。复核全部通过后按首次选择顺序一次带入。
      const pending = [...new Set(entries.map((entry) => entry.request))];
      const results = new Map<string, Map<string, T>>();
      async function verify() {
        while (pending.length && active()) {
          const source = pending.pop()!;
          const { list } = await options.fetch(JSON.parse(source));
          results.set(source, new Map(list.map((row) => [key(row), row])));
        }
      }
      await Promise.all(Array.from({ length: Math.min(3, pending.length) }, verify));
      if (!active()) return;
      const fresh: T[] = [];
      const stale = new Set<string>();
      for (const { row, request } of entries) {
        const latest = results.get(request)?.get(key(row));
        if (!latest || !unchanged(row, latest)) stale.add(key(row));
        else fresh.push(latest);
      }
      if (stale.size) {
        page.value = page.value.filter((row) => !stale.has(key(row)));
        return discard(stale);
      }
      const issue = options.validate?.(fresh);
      if (issue) return message.warning(issue);
      await append(fresh, active);
    } catch (error) {
      if (!active()) return;
      failure.value = title + '带入失败，请核对档案、权限和来源状态后重试';
      options.report?.(error);
    } finally {
      if (token === sequence) appending.value = false;
    }
  }
  return { load, confirm, busy, appending, failure, total, list, rows, targets, tableBinding, count, reviewing, needsReview, clear, review, reset };
}
