import { computed, ref, shallowRef, toRaw, watch, type Ref } from 'vue';
import { PAGE_SIZE, PAGE_SIZE_OPTIONS } from '/@/constants/common-const';
import { compareNumber, displayDecimal } from '/@/lib/decimal';

// 取单元格实际可见值。编码和条码始终按文本处理。
export function detailHeader<T>(numeric: boolean, read: (row: T) => unknown) {
  return {
    headerValue: (row: T) => {
      const value = read(row);
      return numeric ? displayDecimal(value) : String(value ?? '');
    },
    headerCompare: numeric ? compareNumber : undefined,
  };
}

// 行号以校验使用的原始明细为准。同一物料可以有多条未保存行，按行对象区分并兼容 Vue 代理。
export function useSourceRowNumber<T extends object>(source: Ref<readonly T[]>) {
  const positions = computed(() => {
    const map = new Map<T, number>();
    source.value.forEach((row, index) => map.set(toRaw(row), index + 1));
    return map;
  });
  return (row: T) => positions.value.get(toRaw(row));
}

// 仅适用于已经一次加载整单的明细。RecordTable 负责先查询后分页，草稿仍按原始顺序保存。
export function useDetailPage<T extends object>(source: Ref<readonly T[]>, checked?: Ref<string[]>, rowKey?: (row: T) => string) {
  const rowNumber = useSourceRowNumber(source);
  const detailTable = shallowRef<{ reset(): void; hasQuery: boolean; allColumnsHidden?: boolean }>();
  const result = shallowRef<readonly T[]>([]);
  const page = ref(1);
  const size = ref(PAGE_SIZE);
  const offset = computed(() => (page.value - 1) * size.value);
  const matched = computed(() => {
    if (detailTable.value?.allColumnsHidden) return [];
    return detailTable.value?.hasQuery ? result.value : source.value;
  });
  const hasPages = computed(() => !detailTable.value?.allColumnsHidden &&
    (matched.value.length > Math.min(size.value, PAGE_SIZE) || size.value !== PAGE_SIZE));
  const localPage = computed(() => ({ current: page.value, pageSize: size.value }));
  function switchPage(at: number, limit: number) {
    page.value = limit === size.value ? at : 1;
    size.value = limit;
  }
  function queryChanged() {
    page.value = 1;
    if (checked) checked.value = [];
  }
  function syncRows(rows: readonly T[]) {
    result.value = rows;
    const last = Math.max(1, Math.ceil(rows.length / size.value));
    if (page.value > last) page.value = last;
    // 编辑后不再匹配的行不能继续参与批量操作。翻页保留仍在结果内的勾选。
    if (checked?.value.length && rowKey) {
      const visible = new Set(rows.map(rowKey));
      checked.value = checked.value.filter((id) => visible.has(id));
    }
  }
  function reveal(index: number) {
    // 新增和校验使用原单行号，不能在过滤后的序列里定位。
    detailTable.value?.reset?.();
    page.value = Math.floor(Math.max(0, index) / size.value) + 1;
  }
  watch(
    () => PAGE_SIZE_OPTIONS.join(','),
    () => {
      if (!PAGE_SIZE_OPTIONS.includes(String(size.value))) switchPage(1, PAGE_SIZE);
    }
  );
  return { detailTable, page, size, offset, rowNumber, matched, hasPages, localPage, switchPage, queryChanged, syncRows, reveal };
}
