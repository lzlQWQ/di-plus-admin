<script lang="ts">
  import { computed, defineAsyncComponent, defineComponent, getCurrentInstance, h, nextTick, onScopeDispose, reactive, ref, resolveComponent, shallowRef, watch, type PropType } from 'vue';
  import { focusTableRow } from './row-focus';
  import { captureScroll } from '../record-panel/scroll';
  import { useLocalEdit } from './local-edit';
  import type { RecordView } from './index';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS } from '/@/constants/common-const';
  import { theme } from 'ant-design-vue';
  import { queryLocal, type HeaderQuery } from './header-query';
  import { useHeaderFilters } from './header-filters';
  import RecordHeader from './record-header.vue';
  import { observeTableSpace, pinLeadingColumns, selectionColumnWidth } from './table-space';
  import './record-table.less';
  import { mergeColumn, type SavedColumn, type TableColumn } from '/@/components/support/table-operator/table-column-merge';

  // 列设置弹窗本身也使用 RecordTable。只为登记了个人偏好的明细按需加载。
  const TableOperator = defineAsyncComponent(() => import('/@/components/support/table-operator/index.vue').then(module => module.default));

  type Column = {
    companySelect?: () => void;
    companySelected?: boolean;
    companyDisplay?: (row: object) => string;
    reference?: boolean;
    localFilter?: boolean;
    headerQuery?: boolean | 'resize' | 'filter' | 'sort';
    headerFilterGroup?: string;
    headerFilterField?: string;
    headerValue?: (row: object) => string;
    headerCompare?: (left: unknown, right: unknown) => number | undefined;
    personalOrder?: boolean;
    hidden?: boolean;
    visible?: boolean;
    showFlag?: boolean;
    dataIndex?: string;
    key?: string;
    title?: unknown;
    width?: number | string;
    children?: Column[];
    fixed?: unknown;
    configurable?: boolean;
    dynamic?: { field?: { required?: boolean } };
  };
  const fieldOf = (column: Column) => column.headerQuery === false ? '' : column.dataIndex || column.key || '';
  const controls = new Set(['idx', 'index', 'position', 'seq', 'actions', 'tools', 'remove', 'take', 'choice', 'picked', 'settlementTools']);
  function settingsKey(column: Column) {
    const key = column.dataIndex || column.key;
    // 结构列、录入必填列和操作不参与隐藏或换序。
    if (!key || typeof key !== 'string' || controls.has(key) || column.children || column.fixed ||
        (column.configurable === false && column.reference !== true) ||
        column.dynamic?.field?.required || typeof column.title !== 'string' || !column.title ||
        /\*\s*$|^操作$/.test(column.title)) return '';
    return key;
  }
  export default defineComponent({
    name: 'RecordTable',
    inheritAttrs: false,
    props: {
      columns: { type: Array as PropType<readonly object[]>, default: () => [] },
      pinLeading: Array as PropType<readonly string[]>,
      fitRows: Boolean,
      tableId: Number,
      onColumnVisibility: Function as PropType<(keys?: readonly string[]) => void>,
      dataSource: { type: Array as PropType<readonly object[]>, default: () => [] },
      emptyHint: String,
      query: Object,
      localPage: Object as PropType<{ current: number; pageSize: number }>,
      localValue: Function as PropType<(row: any, field: string) => unknown>,
      recordView: Function as PropType<RecordView>,
      scroll: Object,
    },
    emits: ['queryChange', 'rowsChange', 'localTotal', 'localRows'],
    setup(props, { emit, slots, attrs, expose }) {
      const table = resolveComponent('a-table');
      const columnButton = resolveComponent('a-button');
      const { token } = theme.useToken();
      const local = reactive<HeaderQuery>({});
      const query = computed<HeaderQuery>(() => props.query || local);
      const headerFilters = useHeaderFilters();
      const widths = reactive<Record<string, number>>({});
      const privilege = getCurrentInstance()!.appContext.config.globalProperties.$privilege;
      const saved = shallowRef<SavedColumn[]>([]);
      const loaded = ref(false);
      const canRead = computed(() => !!props.tableId && !!privilege?.('support:tableColumn:query'));
      const canConfigure = computed(() => !!props.tableId &&
        ['query', 'update', 'delete'].some(action => privilege?.('support:tableColumn:' + action)));
      const ready = computed(() => !canRead.value || loaded.value);
      // 同一列键以业务原列为准。只对来源列去重，不改变原列或首次空表的身份。
      const input = computed(() => {
        const list = props.columns as Column[];
        if (!list.some(c => c.reference === true)) return list;
        const keys = new Set(list.filter(c => c.reference !== true).map(c => c.dataIndex || c.key));
        return list.filter(c => {
          if (c.reference !== true) return true;
          const key = c.dataIndex || c.key;
          if (!key || keys.has(key)) return false;
          keys.add(key);
          return true;
        });
      });
      const settings = computed(() => {
        if (!canConfigure.value) return [];
        const items: TableColumn[] = [];
        for (const column of input.value) {
          const dataIndex = settingsKey(column);
          if (dataIndex) items.push({ dataIndex, title: String(column.title), width: Number(column.width) || undefined });
        }
        return items;
      });
      // 仅有必填锚列时，也要先读偏好，否则第一批来源和列设置会互相等待。
      const mountOperator = computed(() => !!settings.value.length || (!!props.onColumnVisibility && canRead.value &&
        input.value.some(c => !c.reference && !!(c.dataIndex || c.key))));
      // 仅有修改权的用户也须看到本次已保存的勾选、顺序和列宽。
      const preferences = computed(() =>
        mergeColumn(settings.value.map(column => ({ ...column })), saved.value).newColumns
      );
      watch([() => props.tableId, canRead, canConfigure], () => {
        saved.value = [];
        loaded.value = false;
      }, { flush: 'sync' });
      watch(() => props.tableId, () => {
        for (const key of Object.keys(widths)) delete widths[key];
        if (local.headerSort || local.headerFilters?.length) {
          local.headerSort = undefined;
          local.headerFilters = [];
          if (!props.query) emit('queryChange');
        }
      });
      const visible = computed(() => {
        const list = input.value;
        if (!ready.value) return list.filter(c => c.reference !== true);
        if (!saved.value.length || !settings.value.length) return list;
        const source = new Map(list.map(c => [settingsKey(c), c]));
        const newColumns = preferences.value;
        let slot = 0;
        return list.flatMap(column => {
          if (!settingsKey(column)) return [column];
          const pref = newColumns[slot++];
          if (!pref.showFlag) return [];
          const original = source.get(pref.dataIndex)!;
          return [{ ...original, width: pref.width ?? original.width, personalOrder: true }];
        });
      });
      watch([() => props.onColumnVisibility, () => ready.value ? visible.value : undefined], ([notify, list], [previous]) => {
        if (previous && previous !== notify) previous();
        notify?.(list?.filter(c => c.reference !== true && !c.hidden && c.visible !== false && c.showFlag !== false)
          .map(c => c.dataIndex || c.key || '').filter(Boolean));
      }, { immediate: true });
      onScopeDispose(() => props.onColumnVisibility?.());
      // 只有已应用的个人设置确实隐藏了所有数据列时，才将操作范围置空。初载尚无列定义不等于用户隐藏了所有列。
      const allColumnsHidden = computed(() => !!saved.value.length && !!settings.value.length &&
        !visible.value.some((column) => !controls.has(column.dataIndex || column.key || '')));
      const columns = computed(() =>
        visible.value.map((column) => {
          const field = fieldOf(column);
          if (!field || column.children) return column;
          return {
            ...column,
            sorter: undefined,
            sortOrder: undefined,
            filters: undefined,
            width: widths[field] ?? (column.personalOrder && Number(column.width)
              ? Math.min(1600, Math.max(82, Number(column.width)))
              : Math.max(96, Number(column.width) || 160, typeof column.title === 'string' ? Math.min(260, column.title.length * 14 + 56) : 0)),
          };
        })
      );
      watch(visible, (next, previous) => {
        if (!Object.keys(widths).length) return;
        const before = new Map(previous.map(column => [fieldOf(column), column.width]));
        const after = new Map(next.map(column => [fieldOf(column), column.width]));
        for (const field of Object.keys(widths)) {
          if (!after.has(field) || before.get(field) !== after.get(field)) delete widths[field];
        }
      });
      watch(
        () => PAGE_SIZE_OPTIONS.join(','),
        () => {
          if (props.query?.pageSize != null && !PAGE_SIZE_OPTIONS.includes(String(props.query.pageSize))) {
            Object.assign(props.query, { pageNum: 1, pageSize: PAGE_SIZE });
            emit('queryChange');
          }
        }
      );
      // 只有完整的本地数据集才按列取值。服务端分页绝不在当前页二次筛选。
      // 来源字段只在声明完整且允许筛选的本地集合上查找，不向服务端传递显示文本。
      const canFilterReference = (column: Column) =>
        !props.query && column.localFilter === true && typeof column.headerValue === 'function';
      const localColumns = computed(() => new Map(
        visible.value.filter(c => fieldOf(c) && (c.reference
          ? canFilterReference(c)
          : c.headerQuery !== 'resize' || (!props.query && c.headerValue))).map(c => [fieldOf(c), c])
      ));
      const editing = useLocalEdit(local, (row, field) => {
        const column = localColumns.value.get(field);
        // 行内编辑只冻结本单可编辑值，来源随权限和关联即时刷新。
        if (column?.reference) return;
        const read = column?.headerValue;
        if (read) return read(row);
        return props.localValue ? props.localValue(row, field) : Reflect.get(row, field);
      });
      const customRow = (row: object, index: number) => editing.bind(row, index,
        (attrs['custom-row'] ?? attrs.customRow) as Parameters<typeof editing.bind>[2]);
      function tableBindings() {
        if (props.query || !hasQuery.value) return attrs;
        // 模板和 v-bind 可能传入两种拼写，保留调用方的属性名，并让两者指向同一回调。
        const bindings = { ...attrs };
        if ('custom-row' in attrs) bindings['custom-row'] = customRow;
        if (!('custom-row' in attrs) || 'customRow' in attrs) bindings.customRow = customRow;
        return bindings;
      }
      watch([() => props.query, () => props.tableId, () => props.localPage?.current, () => props.localPage?.pageSize,
        allColumnsHidden, () => local.headerFilters, () => local.headerSort], editing.finish);
      const filtered = computed(() => {
        if (allColumnsHidden.value) return [];
        if (props.query) return props.dataSource;
        return queryLocal(props.dataSource, local, (row, field) => {
          const column = localColumns.value.get(field);
          return column?.reference ? column.headerValue?.(row) : editing.value(row, field);
        },
          (field, left, right) => localColumns.value.get(field)?.headerCompare?.(left, right), editing.sources);
      });
      watch(localColumns, (next, previous) => {
        const removed = (key: string) => previous.has(key) && !next.has(key);
        if (props.query && local.headerFilters?.some(f => previous.get(f.field)?.reference)) {
          local.headerFilters = local.headerFilters.filter(f => !previous.get(f.field)?.reference);
        }
        const active = query.value;
        const sorted = active.headerSort?.field;
        const clearSort = sorted && (removed(sorted) || (previous.has(sorted) && next.get(sorted)?.headerQuery === 'filter'));
        const staleFilter = (key: string) => removed(key) || (previous.has(key) && next.get(key)?.headerQuery === 'sort');
        const clearFilters = active.headerFilters?.some(f => staleFilter(f.field));
        if (!clearSort && !clearFilters) return;
        if (clearSort) active.headerSort = undefined;
        if (clearFilters) active.headerFilters = active.headerFilters!.filter(f => !staleFilter(f.field));
        emit('queryChange');
      });
      // 同一记录列表可切换展示位置。各实例只登记本地查询后的全集，不能用当前页覆盖调用方的跨页勾选。
      const owner = Symbol('record-table');
      const hasQuery = computed(() => !!query.value.headerFilters?.length || !!query.value.headerSort);
      watch(
        [() => props.recordView, () => props.recordView && (allColumnsHidden.value || (!props.query && hasQuery.value)) ? filtered.value : undefined],
        ([sync, items], [previous]) => {
          if (previous && previous !== sync) previous(owner);
          sync?.(owner, items);
        }
      );
      onScopeDispose(() => props.recordView?.(owner));
      watch(() => props.query ? undefined : [...filtered.value], (value, prior) => {
        if (!value || (prior && value.length === prior.length && value.every((item, index) => item === prior[index]))) return;
        emit('localRows', value);
      }, { immediate: true });
      const rows = computed(() => {
        if (!props.localPage) return filtered.value;
        const { current, pageSize } = props.localPage;
        return filtered.value.slice((current - 1) * pageSize, current * pageSize);
      });
      watch(rows, (value, prior) => {
        editing.checkRows(value);
        // 内联 localPage 在父级更新后可被重新创建，避免向父级反复回写同一页。
        if (prior && value.length === prior.length && value.every((item,index)=>item===prior[index])) return;
        emit('rowsChange', value);
      }, { immediate: true });
      watch(
        () => filtered.value.length,
        (value) => emit('localTotal', value),
        { immediate: true }
      );
      function apply(change: HeaderQuery) {
        Object.assign(query.value, change);
        emit('queryChange');
      }
      expose({
        hasQuery,
        allColumnsHidden,
        captureScroll: () => captureScroll(tableRef.value?.$el),
        async focusRow(key: string | number, field?: string, focus = true) {
          await nextTick();
          return !allColumnsHidden.value && focusTableRow(tableRef.value?.$el, key, field, focus);
        },
        reset() {
          Object.assign(query.value, { headerFilters: [], headerSort: undefined });
        },
      });
      function headerCell(data: { column: Column; title?: unknown }) {
        if (data.column.companySelect) return h(columnButton, {
          type: 'dashed', block: true, class: 'company-column',
          'aria-pressed': !!data.column.companySelected,
          onClick: (event: MouseEvent) => { event.stopPropagation(); data.column.companySelect?.(); }
        }, { default: () => String(data.column.title) });
        const field = fieldOf(data.column);
        const original = slots.headerCell?.(data) ?? data.title ?? data.column.title;
        if (!field || typeof field !== 'string' || data.column.children) return original;
        const binding = query.value;
        const { headerFilters: appliedFilters = [], headerSort } = binding;
        const ascending = headerSort?.field === field ? headerSort.asc : null;
        const filter = appliedFilters.find((item) => item.field === field)?.value;
        const group = data.column.headerFilterGroup;
        return h(
          RecordHeader,
          {
            title: typeof data.column.title === 'string' ? data.column.title : field,
            field,
            filterOnly: data.column.reference ? canFilterReference(data.column) : data.column.headerQuery === 'filter',
            // 允许服务端按授权来源列排序，同时保留原有字典、人员及日期筛选器。
            customFilter: data.column.headerQuery === 'sort' || (!!props.query && !!group && data.column.headerQuery === true),
            resizeOnly: data.column.reference ? !canFilterReference(data.column)
              : data.column.headerQuery === 'resize' && (!!props.query || !data.column.headerValue),
            ascending,
            filter,
            disabled: !!attrs.loading,
            onResize(width?: number) {
              if (width == null) delete widths[field];
              else widths[field] = Math.round(Math.min(1600, Math.max(82, width)));
            },
            onSort() {
              if (data.column.reference || query.value !== binding) return;
              apply({ headerSort: ascending === false ? undefined : { field, asc: ascending == null } });
            },
            onFilter(value: string) {
              if (query.value !== binding) return;
              if (data.column.reference && (!canFilterReference(data.column) ||
                localColumns.value.get(field)?.headerValue !== data.column.headerValue)) return;
              const next = (binding.headerFilters ?? []).filter((item) => item.field !== field);
              if (value) next.push({ field, value });
              apply({ headerFilters: next });
            },
          },
          {
            default: () => original,
            filter: () => data.column.headerQuery !== 'sort' && group
              && headerFilters?.get(group)?.(data.column.headerFilterField ?? field, !!attrs.loading, () => emit('queryChange')),
          }
        );
      }
      // Ant 的 scroll.y 只限制表体。把剩余高度留给表格外壳，末页不足一屏时分页位置保持不变。
      const bodyHeight = ref<number>();
      const tableRef = shallowRef<{ $el: HTMLElement } | null>(null);
      const pinWidth = ref(0);
      watch([tableRef, () => !!props.pinLeading?.length], ([instance, enabled], _, cleanup) => {
        const el = instance?.$el;
        if (!enabled || !el?.closest || typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(([entry]) => {
          pinWidth.value = Math.floor(entry.contentRect.width);
        });
        observer.observe(el);
        cleanup(() => observer.disconnect());
      }, { flush: 'post' });
      watch([tableRef, () => props.fitRows], ([instance, fitRows], _, cleanup) => {
        if (typeof ResizeObserver === 'undefined' || !instance?.$el?.closest) return;
        const stop = observeTableSpace(instance.$el, height => { bodyHeight.value = height; }, fitRows);
        if (stop) cleanup(stop);
      }, { flush: 'post' });
      // 业务提示只描述当前查询，不能由空结果推断无权限或没有上游单据。
      function emptyText() {
        const filtered = props.dataSource.length > 0 || !!query.value.headerFilters?.length;
        return h('div', { class: 'record-empty', role: 'status' }, [
          h('div', '当前查询暂无记录'),
          h('div', { class: 'record-empty-hint' }, filtered ? '可调整表头筛选条件后再查询' : props.emptyHint),
        ]);
      }
      return () => {
        const { action, ...tableSlots } = slots;
        // Ant 默认在触发 onChange 前丢掉当前 dataSource 之外的键。仅对共用列表的本地分页开启保留，筛选范围仍由 recordView 校准。
        const selection = attrs.rowSelection as { preserveSelectedRowKeys?: boolean; type?: string } | undefined;
        const check = (attrs.rowSelection ?? attrs['row-selection']) as { columnWidth?: number | string } | undefined;
        const preservePageKeys = props.localPage && !props.query && props.recordView && selection &&
          selection.type !== 'radio' && selection.preserveSelectedRowKeys == null;
        const grid = h(
          table,
          {
            ...tableBindings(),
            ...(preservePageKeys ? { rowSelection: { ...selection, preserveSelectedRowKeys: true } } : {}),
            ref: tableRef,
            class: ['record-table', attrs.class],
            style: [
              attrs.style,
              {
                '--record-accent': token.value.colorPrimary,
                '--record-surface': token.value.colorBgContainer,
                '--record-ink': token.value.colorTextBase,
              },
            ],
            dataSource: rows.value,
            columns: props.pinLeading
              ? pinLeadingColumns(columns.value, props.pinLeading, pinWidth.value, check ? Number(check.columnWidth) || selectionColumnWidth : 0)
              : columns.value,
            tableLayout: 'fixed',
            scroll: {
              ...props.scroll,
              y: bodyHeight.value ?? props.scroll?.y,
              x: columns.value.reduce((n, c) => n + (Number(c.width) || 160), attrs.rowSelection || attrs['row-selection'] ? selectionColumnWidth : 0),
            },
          },
          {
            ...tableSlots, headerCell,
            ...(props.emptyHint && !slots.emptyText && !attrs.loading ? { emptyText } : {}),
            ...(columns.value.some(c => c.companyDisplay) ? {
              bodyCell: (data: {column:Column;record:object;text:unknown}) => data.column.companyDisplay
                ? [data.column.companyDisplay(data.record)] : slots.bodyCell?.(data) ?? [],
            } : {}),
          }
        );
        // 内嵌表格共用一行工具栏。列设置权限不影响业务操作。
        const actions = action?.();
        if (!actions?.length && !props.tableId) return grid;
        if (!actions?.length && !mountOperator.value) return [null, grid];
        const tools = h('div', { class: 'table-btn-block' }, [
          actions?.length ? h('div', { class: 'table-operate-block' }, actions) : null,
          mountOperator.value ? h('div', { class: 'table-setting-block' }, [
            h(TableOperator, {
              key: props.tableId, tableId: props.tableId, embedded: true, showFullscreen: false,
              modelValue: preferences.value,
              onPreferences: (preferences: SavedColumn[]) => { saved.value = preferences; loaded.value = true; },
              onColumnsState: (state?: SavedColumn[]) => { loaded.value = state !== undefined; },
            }),
          ]) : null,
        ]);
        if (!settings.value.length) return [tools, grid];
        // 所有数据列都被隐藏时仍保留齿轮，避免单独显示移除按钮或擅自还原个人偏好。
        return [tools, allColumnsHidden.value ? h('div', { role: 'status' }, '所有列已隐藏，请在列设置中重新勾选') : grid];
      };
    },
  });
</script><style scoped>
  .company-column { text-align: left; padding-inline: 4px; font-weight: inherit; }
  .ant-btn.company-column[aria-pressed='true'] {
    background: var(--di-selected);
    border: 1px solid var(--di-link);
    color: var(--di-link);
    box-shadow: inset 0 -2px var(--di-link);
  }
</style>
