import { computed } from 'vue';
import { useReferenceFields, type ReferenceColumn } from '/@/components/business/design/reference-fields';
import { useUserStore } from '/@/store/modules/system/user';
import type { Combination, Item, ItemBrand, ItemColor, ItemSize } from '/@/api/business/product/item/item-model';
import type { Id } from '/@/types/id';
import { amounts } from '/@/api/business/product/sku-model';

// 选项主标签和提交值保持原义，授权的来源字段只作补充说明。
export function referenceText<Row extends object>(columns: readonly { title: string; companyDisplay(row: Row): string }[], row: Row) {
  return columns.flatMap((column) => {
    const value = column.companyDisplay(row);
    return value && value !== '—' ? [column.title + ' ' + value] : [];
  }).join('\u3000');
}

interface ReferenceTarget<Row> {
  rows: () => readonly Row[];
  enabled?: () => boolean;
  view?: 'list' | 'detail';
}

interface VariantTarget<Row> extends ReferenceTarget<Row> {
  id: (row: Row) => Id | undefined | null;
}

export function useItemSizes<Row extends object>(target: VariantTarget<Row>) {
  const user = useUserStore();
  return useReferenceFields<Row>({
    source: 'productSize', label: '尺码', slot: 'size', view: target.view ?? 'list',
    rows: target.rows, id: (row) => (row as { disabledFlag?: boolean }).disabledFlag === true ? undefined : target.id(row),
    enabled: () => (target.enabled?.() ?? true) && user.canViewField('productItem', 'sizes') && user.hasPermission('product:sizeGroup:query'),
  });
}

export function useItemColors<Row extends object>(target: VariantTarget<Row>) {
  const user = useUserStore();
  return useReferenceFields<Row>({
    source: 'productColor', label: '颜色', slot: 'color', view: target.view ?? 'list',
    rows: target.rows, id: (row) => (row as { disabledFlag?: boolean }).disabledFlag === true ? undefined : target.id(row),
    enabled: () => (target.enabled?.() ?? true) && user.canViewField('productItem', 'colors') && user.hasPermission('product:color:query'),
  });
}

interface SkuTarget<Row> extends ReferenceTarget<Row> {
  item: () => Item;
  axis: (row: Row) => Pick<Combination, 'itemSizeId' | 'itemColorId' | 'itemBrandId'>;
  sku: (row: Row) => Id | undefined;
  barcode: () => boolean;
  price: () => boolean;
  dimensions?: boolean;
  brands?: () => ReadonlyMap<Id, string>;
  visible?: (field: 'itemColorId' | 'itemSizeId' | 'itemBrandId') => boolean;
}

// 条码和价格入口按规格主键鉴权，返回同一款号的档案字段。列身份取归属模块和字段编码。
export function skuReferenceColumns<Row>(columns: readonly ReferenceColumn<Row>[]): ReferenceColumn<Row>[] {
  const byField = new Map<string, ReferenceColumn<Row>[]>();
  for (const column of columns) {
    if (!column.owner || !column.fieldCode) continue;
    const key = ['reference', 'sku', column.owner, column.fieldCode].join('.');
    const group = byField.get(key);
    if (group) group.push(column);
    else byField.set(key, [column]);
  }
  return [...byField].map(([key, group]) => {
    const first = group[0];
    const text = (row: Row) => {
      for (const column of group) {
        const value = column.headerValue(row);
        if (value) return value;
      }
      return '';
    };
    return {
      ...first, key, dataIndex: key, title: first.fieldLabel ? '款号·' + first.fieldLabel : first.title,
      headerValue: text, companyDisplay: (row) => text(row) || '—',
    };
  });
}

export function useSkuReferences<Row extends object>(target: SkuTarget<Row>) {
  const user = useUserStore();
  const enabled = () => (target.enabled?.() ?? true) && user.canViewField('productItem', 'skus');
  const shown = (field: 'itemColorId' | 'itemSizeId' | 'itemBrandId') => !target.visible || target.visible(field);
  // 规格保存的是款内行主键。手工行可能和档案同码，不能按编码、名称或款内行号回查。
  const sizeRows = computed(() => new Map(target.item().sizes?.flatMap((row) => row.id ? [[row.id, row] as const] : [])));
  const colorRows = computed(() => new Map(target.item().colors?.flatMap((row) => row.id ? [[row.id, row] as const] : [])));
  const brandRows = computed(() => new Map(target.item().brands?.flatMap((row) => row.id ? [[row.id, row] as const] : [])));
  const sizeOf = (row: Row) => sizeRows.value.get(target.axis(row).itemSizeId);
  const colorOf = (row: Row) => colorRows.value.get(target.axis(row).itemColorId);
  const brandOf = (row: Row) => {
    const id = target.axis(row).itemBrandId;
    return id ? brandRows.value.get(id) : undefined;
  };
  const linked = <T extends object>(read: (row: Row) => T | undefined) =>
    [...new Set(target.rows().map(read).filter((entry): entry is T => !!entry))];
  // 概览筛选与表格用同一批来源行。即使某色码尚未生成规格，也可查看已获权限的来源字段。
  const sizes = useItemSizes<ItemSize>({
    enabled: () => enabled() && (target.dimensions || shown('itemSizeId')), view: target.view, id: (row) => row.sizeId,
    rows: () => target.dimensions ? target.item().sizes ?? [] : linked(sizeOf),
  });
  const colors = useItemColors<ItemColor>({
    enabled: () => enabled() && (target.dimensions || shown('itemColorId')), view: target.view, id: (row) => row.colorId,
    rows: () => target.dimensions ? target.item().colors ?? [] : linked(colorOf),
  });
  const brands = useReferenceFields<ItemBrand>({
    source: 'productBrand', label: '品牌', slot: 'brand', view: target.view ?? 'list', id: (row) => row.brandId,
    rows: () => target.brands ? [...brandRows.value].flatMap(([id, row]) => target.brands!().has(id) ? [row] : []) : linked(brandOf),
    enabled: () => enabled() && (!!target.brands || shown('itemBrandId')) && !!target.item().splitBrandFlag && user.canViewField('productItem', 'brands') &&
      user.canViewField('productBrand', 'name') && user.hasPermission('product:brand:query'),
  });
  const skuRows = computed(() => new Map(target.item().skus?.map((row) => [row.id, row])));
  const routes = computed(() => {
    const barcode: Row[] = [];
    const price: Row[] = [];
    if (!enabled() || target.item().ownerSetId || !user.hasPermission('product:item:query')) return { barcode, price };
    const seeBarcode = target.barcode() && user.hasPermission('product:barcode:query') && user.canViewField('productBarcode', 'barcode');
    const seePrice = target.price() && user.hasPermission('product:price:query');
    const priceField = (key: string) => user.canViewField('productPrice', key) && user.canViewField('productSku', key);
    for (const row of target.rows()) {
      const id = target.sku(row);
      const sku = id && skuRows.value.get(id);
      if (!sku) continue;
      if (seeBarcode && sku.barcode) barcode.push(row);
      else if (seePrice && ((priceField('priceApprovedFlag') && sku.priceApprovedFlag === true) ||
        amounts.some((key) => priceField(key) && sku[key] != null))) price.push(row);
    }
    return { barcode, price };
  });
  const barcodes = useReferenceFields<Row>({
    source: 'productBarcode', label: '款号', slot: 'barcode', view: target.view ?? 'list',
    rows: () => routes.value.barcode, id: target.sku, enabled: () => !!routes.value.barcode.length,
  });
  const prices = useReferenceFields<Row>({
    source: 'productPrice', label: '款号', slot: 'price', view: target.view ?? 'list',
    rows: () => routes.value.price, id: target.sku, enabled: () => !!routes.value.price.length,
  });
  function project<T extends object, C extends { companyDisplay(row: T): string; headerValue(row: T): string }>(
    column: C, read: (row: Row) => T | undefined
  ) {
    return {
      ...column,
      companyDisplay(row: Row) {
        const record = read(row);
        return record ? column.companyDisplay(record) : '—';
      },
      headerValue(row: Row) {
        const record = read(row);
        return record ? column.headerValue(record) : '';
      },
    };
  }
  const sources = [colors, sizes, brands, barcodes, prices];
  return {
    columns: computed(() => [
      // 尺码和款色也供上方独立筛选器显示。个人表格隐藏对应列时不再追加其来源列。
      ...(shown('itemColorId') ? colors.columns.value.map((column) => project(column, colorOf)) : []),
      ...(shown('itemSizeId') ? sizes.columns.value.map((column) => project(column, sizeOf)) : []),
      ...(shown('itemBrandId') ? brands.columns.value.map((column) => project(column, brandOf)) : []),
      ...skuReferenceColumns([...barcodes.columns.value, ...prices.columns.value]),
    ]),
    colorText: (row: ItemColor) => referenceText(colors.columns.value, row),
    sizeText: (row: ItemSize) => referenceText(sizes.columns.value, row),
    brandText(id: Id) {
      const row = brandRows.value.get(id);
      return row ? referenceText(brands.columns.value, row) : '';
    },
    failed: computed(() => sources.some((entry) => entry.failed.value)),
    loading: computed(() => sources.some((entry) => entry.loading.value)),
    async reload() {
      await Promise.all(sources.filter((entry) => entry.failed.value).map((entry) => entry.reload()));
    },
  };
}
