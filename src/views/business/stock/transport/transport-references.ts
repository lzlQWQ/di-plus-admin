import { computed } from 'vue';
import { useReferenceFields } from '/@/components/business/design/reference-fields';
import type { Module } from '/@/components/business/design/modules';
import type { Candidate, DocumentRow, Line, SourceKeys } from '/@/api/business/stock/transport/transport-model';
import { allowedSources, resource, sources } from '/@/constants/business/stock/transport/transport-const';
import { useUserStore } from '/@/store/modules/system/user';

type Source = NonNullable<Line['sourceType']>;
type ReferenceRow = Line | Candidate;

// 仅这些来源的 value/sourceId 就是单头键。库存批次和采购明细不能按行键查原单。
const documents = {
  PROGRESS: 'supplyProgress',
  SALE: 'stockSale',
  PACKING: 'stockPacking',
  FABRIC: 'supplyFabricDelivery',
  ACCESSORY: 'supplyAccessoryDelivery',
  ALLOCATE: 'stockAllocate',
} as const satisfies Partial<Record<Source, Module>>;

// 新行只带入服务端返回的只读关联键。保存仍由原业务清单逐项组装。
export function linkedKeys(item: Candidate, type: Source): SourceKeys {
  if (type === 'PURCHASE' && item.sourceParentId &&
      (item.sourceParentKind === 'fabricPurchase' || item.sourceParentKind === 'accessoryPurchase')) {
    return { sourceParentKind: item.sourceParentKind, sourceParentId: item.sourceParentId };
  }
  if (type === 'PACKING' && item.saleId && item.saleNumber?.trim()) return { saleId: item.saleId, saleNumber: item.saleNumber };
  if (type === 'LOT' && (item.itemId || item.skuId)) return { itemId: item.itemId, skuId: item.skuId };
  return {};
}

export function warehouseVisible(user: Pick<ReturnType<typeof useUserStore>, 'canViewField' | 'hasPermission'>) {
  return user.hasPermission('stock:transport:query') && user.canViewField(resource, 'warehouseId') &&
    user.hasPermission('basic:warehouse:query') && ['code', 'name'].every(field => user.canViewField('basicWarehouse', field));
}

export function useTransportSources<Row extends ReferenceRow>(options: {
  kind: () => DocumentRow['kind'];
  rows: () => readonly Row[];
  enabled: () => boolean;
  view: 'list' | 'detail';
  selectedType?: () => Line['sourceType'];
}) {
  const user = useUserStore();
  const enabled = computed(() => options.enabled() && user.hasPermission('stock:transport:query') &&
    ['kind', 'lines', 'sourceType', 'sourceId'].every(field => user.canViewField(resource, field)));
  const type = (row: Row) => 'value' in row ? options.selectedType?.() : row.sourceType;
  const id = (row: Row) => 'value' in row ? row.label?.trim() && row.value : row.sourceLabel?.trim() && row.sourceId;
  function available(source: Source) {
    if (!enabled.value) return false;
    const kind = options.kind();
    return !!kind && !!allowedSources[kind]?.includes(source) &&
      (options.selectedType?.() === source || options.rows().some(row => type(row) === source));
  }
  // 混装柜可同时引用几类同号单据。查询和显示都按每一行的类型筛选，避免同号串值。
  const fields = (Object.keys(documents) as (keyof typeof documents)[]).map(source => useReferenceFields<Row>({
    source: documents[source],
    slot: 'transport-' + source,
    label: sources[source],
    rows: options.rows,
    view: options.view,
    enabled: () => available(source),
    id: row => type(row) === source ? id(row) : undefined,
  }));
  // 装箱计划也可能来自成品入库。仅按授权回传的出库单键反查，不能用计划键或单号拼接。
  const sale = (row: Row) => type(row) === 'PACKING' && id(row) && row.saleNumber?.trim() ? row.saleId : undefined;
  const canReadSale = computed(() => available('PACKING') && user.hasPermission('stock:packing:query') &&
    ['kind', 'documentNumber', 'number', 'status', 'quantity'].every(key => user.canViewField('stockPacking', key)) &&
    user.hasPermission('stock:sale:query') && user.canViewField('stockSale', 'number') && options.rows().some(row => !!sale(row)));
  const saleLabel = (row: Row) => canReadSale.value && sale(row) ? row.saleNumber ?? '' : '';
  fields.push(useReferenceFields<Row>({
    source: 'stockSale', label: '装箱原出库单', slot: 'transport-packing-sale', rows: options.rows, view: options.view,
    enabled: () => canReadSale.value, id: sale,
  }));
  // 一张空运单可含两类采购明细，显示权限以对应采购单头为准，不能把采购行号当原单号。
  for (const [source, label] of [['fabricPurchase', '面料采购单'], ['accessoryPurchase', '辅料采购单']] as const) {
    const matches = (row: Row) => type(row) === 'PURCHASE' && row.sourceParentKind === source && !!id(row) && !!row.sourceParentId;
    fields.push(useReferenceFields<Row>({
      source, label, slot: 'transport-' + source, rows: options.rows, view: options.view,
      enabled: () => available('PURCHASE') && user.canViewField(resource, 'quantity') && options.rows().some(matches),
      id: row => matches(row) ? row.sourceParentId : undefined,
    }));
  }
  // 批次号不是款号键。仅在没有授权款号键但有真实 SKU 键时，按条码模块的权限回读归属款号。
  for (const [source, label] of [['productItem', '款号'], ['productBarcode', '条码']] as const) {
    const read = (row: Row) => {
      if (type(row) !== 'LOT' || !id(row)) return;
      return source === 'productItem' ? row.itemId : !row.itemId ? row.skuId : undefined;
    };
    fields.push(useReferenceFields<Row>({
      source, label, slot: 'transport-' + source, rows: options.rows, view: options.view,
      enabled: () => available('LOT') && user.canViewField(resource, 'warehouseId') && options.rows().some(row => !!read(row)),
      id: read,
    }));
  }
  return {
    saleColumns: computed(() => canReadSale.value ? [{
      title: '装箱原出库单号', dataIndex: 'saleNumber', width: 200, headerValue: saleLabel,
      customRender: ({ record }: { record: Row }) => saleLabel(record) || '—',
    }] : []),
    columns: computed(() => fields.flatMap(field => field.columns.value)),
    loading: computed(() => fields.some(field => field.loading.value)),
    failed: computed(() => fields.some(field => field.failed.value)),
    retry: () => Promise.all(fields.filter(field => field.failed.value).map(field => field.reload())),
  };
}
