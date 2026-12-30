import { computed, shallowRef } from 'vue';
import type { Item, Sku } from '/@/api/business/product/item/item-model';
import type { Id } from '/@/types/id';
import { useUserStore } from '/@/store/modules/system/user';
import { useReferenceFields } from '/@/components/business/design/reference-fields';
import { referenceText, useItemColors, useItemSizes } from './variant-reference';

interface Choice {
  value: Id;
  colorId?: Id;
  sizeId?: Id;
  colorDisabled?: boolean;
  sizeDisabled?: boolean;
  brandId?: Id;
  color?: string;
  size?: string;
  brand?: string;
  barcode?: string;
  barcodeId?: Id;
}

// 独立子款与内建子款可以有同名色码。逐子款先按款内主键解出档案主键，再合批读取。
export function childChoices(item: Item, previous?: Id): Choice[] {
  const colors = new Map(item.colors?.map((row) => [row.id, row]));
  const sizes = new Map(item.sizes?.map((row) => [row.id, row]));
  const brands = new Map(item.brands?.map((row) => [row.id, row]));
  return (item.skus ?? []).filter((sku) => sku.disabledFlag === false || sku.id === previous).map((sku: Sku) => {
    const color = colors.get(sku.itemColorId);
    const size = sizes.get(sku.itemSizeId);
    const brand = sku.itemBrandId ? brands.get(sku.itemBrandId) : undefined;
    return {
      value: sku.id, colorId: color?.colorId, sizeId: size?.sizeId, brandId: brand?.brandId,
      colorDisabled: color?.disabledFlag, sizeDisabled: size?.disabledFlag,
      color: color?.name || color?.code, size: size?.name || size?.code, brand: brand?.brandName, barcode: sku.barcode,
      barcodeId: !item.ownerSetId && sku.barcode ? sku.id : undefined,
    };
  });
}

export function useChildChoices(enabled: () => boolean, showBarcode: () => boolean) {
  const user = useUserStore();
  const candidates = shallowRef<Record<Id, Choice[]>>({});
  const rows = computed(() => Object.values(candidates.value).flat());
  const visible = () => enabled() && user.hasPermission('product:item:query') && user.canViewField('productItem', 'parts') &&
    user.canViewField('productItem', 'mappings') && user.canViewField('productItem', 'skus');
  const showBrand = () => user.canViewField('productItem', 'brands') && user.canViewField('productBrand', 'name') &&
    user.hasPermission('product:brand:query');
  const target = { rows: () => rows.value, enabled: () => visible() && !!rows.value.length };
  const colors = useItemColors<Choice>({ ...target, id: (row) => (row.colorDisabled ? undefined : row.colorId) });
  const sizes = useItemSizes<Choice>({ ...target, id: (row) => (row.sizeDisabled ? undefined : row.sizeId) });
  const brands = useReferenceFields<Choice>({
    source: 'productBrand', label: '品牌', slot: 'brand', rows: target.rows, id: (row) => row.brandId,
    enabled: () => target.enabled() && showBrand() && rows.value.some((row) => !!row.brandId),
  });
  const barcodes = useReferenceFields<Choice>({
    source: 'productBarcode', label: '子款', slot: 'barcode', rows: target.rows, id: (row) => row.barcodeId,
    enabled: () => target.enabled() && showBarcode() && rows.value.some((row) => !!row.barcodeId),
  });
  const sources = [colors, sizes, brands, barcodes];
  const options = computed(() => {
    const entries: Record<Id, { value: Id; label: string; reference: string }[]> = {};
    if (!visible()) return entries;
    const columns = sources.flatMap((source) => source.columns.value);
    for (const [partId, choices] of Object.entries(candidates.value)) {
      entries[partId] = choices.map((row) => ({
        value: row.value,
        label: [
          user.canViewField('productItem', 'colors') && row.color, user.canViewField('productItem', 'sizes') && row.size,
          showBrand() && row.brand, showBarcode() && row.barcode,
        ].filter(Boolean).join(' / ') || '—',
        reference: referenceText(columns, row),
      }));
    }
    return entries;
  });
  return {
    candidates, options,
    summary: (partId: Id, value: Id) => options.value[partId]?.find((option) => option.value === value)?.reference,
    failed: computed(() => sources.some((source) => source.failed.value)),
    loading: computed(() => sources.some((source) => source.loading.value)),
    reload: () => Promise.all(sources.filter((source) => source.failed.value).map((source) => source.reload())),
  };
}
