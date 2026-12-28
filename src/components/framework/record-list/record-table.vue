<script lang="ts">
  import { computed, defineComponent, h, onBeforeUnmount, onMounted, reactive, ref, resolveComponent, watch, type PropType } from 'vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS } from '/@/constants/common-const';
  import { theme } from 'ant-design-vue';
  import { queryLocal, type HeaderQuery } from './header-query';
  import { useHeaderFilters } from './header-filters';
  import RecordHeader from './record-header.vue';
  import { observeTableSpace, selectionColumnWidth } from './table-space';
  import './record-table.less';

  type Column = {
    companySelect?: () => void;
    companySelected?: boolean;
    companyDisplay?: (row: object) => string;
    headerQuery?: boolean | 'resize' | 'filter';
    headerFilterGroup?: string;
    headerFilterField?: string;
    headerValue?: (row: object) => string;
    headerCompare?: (left: unknown, right: unknown) => number | undefined;
    personalOrder?: boolean;
    dataIndex?: string;
    key?: string;
    title?: unknown;
    width?: number | string;
    children?: Column[];
  };
  const fieldOf = (column: Column) => column.headerQuery === false ? '' : column.dataIndex || column.key || '';
  export default defineComponent({
    name: 'RecordTable',
    inheritAttrs: false,
    props: {
      columns: { type: Array as PropType<readonly object[]>, default: () => [] },
      dataSource: { type: Array as PropType<readonly object[]>, default: () => [] },
      query: Object,
      localPage: Object as PropType<{ current: number; pageSize: number }>,
      localValue: Function as PropType<(row: any, field: string) => unknown>,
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
      const columns = computed(() =>
        (props.columns as Column[]).map((column) => {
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
      watch(() => props.columns as Column[], (next, previous) => {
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
      const localColumns = computed(() => new Map(
        (props.columns as Column[]).filter(c => fieldOf(c) && (c.headerValue || c.headerQuery !== 'resize')).map(c => [fieldOf(c), c])
      ));
      const filtered = computed(() => {
        if (props.query) return props.dataSource;
        if (!localColumns.value.size) return queryLocal(props.dataSource, local, props.localValue);
        return queryLocal(props.dataSource, local, (row, field) => {
          const read = localColumns.value.get(field)?.headerValue;
          if (read) return read(row);
          return props.localValue ? props.localValue(row, field) : Reflect.get(row, field);
        }, (field, left, right) => localColumns.value.get(field)?.headerCompare?.(left, right));
      });
      watch(localColumns, (next, previous) => {
        const removed = (key: string) => previous.has(key) && !next.has(key);
        if (local.headerSort && removed(local.headerSort.field)) local.headerSort = undefined;
        if (local.headerFilters?.some(f => removed(f.field))) local.headerFilters = local.headerFilters.filter(f => !removed(f.field));
      });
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
        hasQuery: computed(() => !!query.value.headerFilters?.length || !!query.value.headerSort),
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
        const { headerFilters: appliedFilters = [], headerSort } = query.value;
        const ascending = headerSort?.field === field ? headerSort.asc : null;
        const filter = appliedFilters.find((item) => item.field === field)?.value;
        const group = data.column.headerFilterGroup;
        return h(
          RecordHeader,
          {
            title: typeof data.column.title === 'string' ? data.column.title : field,
            field,
            filterOnly: data.column.headerQuery === 'filter',
            resizeOnly: data.column.headerQuery === 'resize' && (!!props.query || !data.column.headerValue),
            ascending,
            filter,
            disabled: !!attrs.loading,
            onResize(width?: number) {
              if (width == null) delete widths[field];
              else widths[field] = Math.round(Math.min(1600, Math.max(82, width)));
            },
            onSort() {
              apply({ headerSort: ascending === false ? undefined : { field, asc: ascending == null } });
            },
            onFilter(value: string) {
              const next = appliedFilters.filter((item) => item.field !== field);
              if (value) next.push({ field, value });
              apply({ headerFilters: next });
            },
          },
          {
            default: () => original,
            filter: () => group && headerFilters?.get(group)?.(data.column.headerFilterField ?? field, !!attrs.loading, () => emit('queryChange')),
          }
        );
      }
      // Ant 的 scroll.y 只限制表体。把剩余高度留给表格外壳，末页不足一屏时分页位置保持不变。
      const bodyHeight = ref<number>();
      let stop: (() => void) | undefined;
      let tableRef: { $el: HTMLElement } | null;
      onMounted(() => {
        if (typeof ResizeObserver === 'undefined' || !tableRef?.$el?.closest) return;
        stop = observeTableSpace(tableRef.$el, (height) => {
          bodyHeight.value = height;
        });
      });
      onBeforeUnmount(() => stop?.());
      return () =>
        h(
          table,
          {
            ...attrs,
            ref: (component: unknown) => {
              tableRef = component as typeof tableRef;
            },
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
            columns: columns.value,
            tableLayout: 'fixed',
            scroll: {
              ...props.scroll,
              y: bodyHeight.value ?? props.scroll?.y,
              x: columns.value.reduce((n, c) => n + (Number(c.width) || 160), attrs.rowSelection || attrs['row-selection'] ? selectionColumnWidth : 0),
            },
          },
          {
            ...slots, headerCell,
            ...(columns.value.some(c => c.companyDisplay) ? {
              bodyCell: (data: {column:Column;record:object;text:unknown}) => data.column.companyDisplay
                ? [data.column.companyDisplay(data.record)] : slots.bodyCell?.(data) ?? [],
            } : {}),
          }
        );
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
