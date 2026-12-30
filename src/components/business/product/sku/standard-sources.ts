import { computed, shallowRef } from 'vue';
import { useReferenceFields } from '/@/components/business/design/reference-fields';
import type { SkuSources } from '/@/api/business/product/sku-model';

export const standardSources = [
  { source: 'productColor', label: '标准色', key: 'colorId', field: 'colorName' },
  { source: 'productSize', label: '标准尺码', key: 'sizeId', field: 'sizeName' },
  { source: 'productBrand', label: '品牌', key: 'brandId', field: 'brandName' },
] as const;
type StandardField = typeof standardSources[number]['field'];
export type ReadStandard = (field: StandardField) => boolean;

// 不回退到 itemColorId / itemSizeId / itemBrandId。手填值和不可见的标准档案保持空白。
export function useStandardSources<Row extends object>(options: {
  rows: () => readonly Row[];
  read: ReadStandard;
  ids: (row: Row) => SkuSources | undefined;
  enabled: () => boolean;
  brand?: boolean;
  refreshKey?: () => unknown;
}) {
  const groups = standardSources.filter(({ key }) => key !== 'brandId' || options.brand !== false).map(({ source, label, key, field }) =>
    useReferenceFields<Row>({
      source, label, slot: key, rows: options.rows, refreshKey: options.refreshKey,
      enabled: () => options.enabled() && options.read(field),
      id: (row) => options.ids(row)?.[key],
    })
  );
  const columns = computed(() => groups.flatMap((group) => group.columns.value));
  function description(row: Row) {
    return columns.value.flatMap((column) => {
      const value = column.headerValue(row);
      return value ? [column.title + ' ' + value] : [];
    }).join(' · ');
  }
  return { columns, description };
}

// 选择与回读都整组替换，缺失键不会继承上一次选择。只读键不进入目标草稿。
export function separateSources<T extends SkuSources>(row: T) {
  const { colorId, sizeId, brandId, ...draft } = row;
  return { ids: { colorId, sizeId, brandId }, draft };
}

export function useSelectedSources() {
  const sources = shallowRef<SkuSources>({});
  function select<T extends SkuSources>(row: T) {
    const { ids, draft } = separateSources(row);
    sources.value = ids;
    return draft;
  }
  return { sources, select, reset: () => { sources.value = {}; } };
}
