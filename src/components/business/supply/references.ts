import { computed } from 'vue';
import { useReferenceFields } from '/@/components/business/design/reference-fields';
import { configs, labels } from '/@/api/business/supply/supply-meta';
import type { SupplyOption, SupplyRow } from '/@/api/business/supply/supply-api';

export type SupplyReference = { source: string; id: string };
export type SupplyReferenceOwner = { referenceKeys?: Record<string, SupplyReference> };
/** Ant Select 会将选项上的其他属性透传给 DOM。业务元数据只在原数组里按值匹配。 */
export function selectOptions(options?: (SupplyOption & { disabled?: boolean })[]) {
  return options?.map(({ value, label, disabled }) => disabled == null ? { value, label } : { value, label, disabled });
}

const direct: Record<string, string> = {
  warehouseId: 'basicWarehouse', binId: 'basicLocation', styleId: 'productItem',
  factoryId: 'partnerFactory', processId: 'processOutsource', accountId: 'basicBankAccount',
  subjectId: 'supplySubject', parentId: 'supplySubject', mpsId: 'mpsOrder',
  qualityPlanId: 'qualityPlan', qualityCustomerId: 'customer',
};
const mapped: Record<string, string[]> = {
  purchaseId: ['fabricPurchase', 'accessoryPurchase'], productionId: ['productionOrder'],
  mpsLineId: ['mpsOrder'], reservationId: ['supplyHold', 'supplyTransit'],
  materialId: ['materialItem', 'materialAccessory'], originalId: ['materialItem', 'materialAccessory'],
  party: ['partnerSupplier', 'partnerFactory'], demand: ['materialPlan'],
};
const sourceLabels: Record<string, string> = {
  fabricPurchase: '面料采购', accessoryPurchase: '辅料采购', materialItem: '面料',
  materialAccessory: '辅料', partnerSupplier: '供应商', partnerFactory: '加工厂',
};
function targets(kind: string, key: string): string[] {
  if (kind === 'FabricDelivery' || kind === 'FabricQuality') {
    if (key === 'materialId') return ['materialItem'];
    if (key === 'purchaseId') return ['fabricPurchase'];
  }
  if (kind === 'AccessoryDelivery' || kind === 'AccessoryQuality') {
    if (key === 'materialId') return ['materialAccessory'];
    if (key === 'purchaseId') return ['accessoryPurchase'];
  }
  if (key !== 'sourceId') return direct[key] ? [direct[key]] : mapped[key] ?? [];
  if (kind === 'FabricQuality' || kind === 'AccessoryQuality') return [
    'supplyReceipt', 'supplyInbound', ...(kind === 'FabricQuality'
      ? ['supplyFabricDelivery', 'materialItem', 'fabricPurchase']
      : ['supplyAccessoryDelivery', 'materialAccessory', 'accessoryPurchase']),
  ];
  const sources = configs[kind]?.sources.map(s => 'supply' + s[0].toUpperCase() + s.slice(1)) ?? [];
  return kind === 'Inbound' ? [...sources, 'supplyReturn', 'supplyReceipt'] : sources;
}

export function referenceId(value: unknown) {
  return typeof value === 'string' && /^[1-9]\d{0,18}$/.test(value)
    && (value.length < 19 || value <= '9223372036854775807') ? value : undefined;
}

/** 宏观排产只显示生产明细标签，主表 ID 必须来自后端另附的授权关联。 */
export function productionOrderId(owner: unknown) {
  const link = (owner as SupplyReferenceOwner | undefined)?.referenceKeys?.productionId;
  return link?.source === 'productionOrder' ? referenceId(link.id) : undefined;
}

/** 明细键不能当单头键。多来源、物料类别、往来单位只采信后端按权限返回的关联。 */
export function supplyReference(kind: string, key: string, value: unknown, owner?: unknown): SupplyReference | undefined {
  if (key === 'demand') {
    const parts = typeof value === 'string' ? value.split('/') : [];
    const id = parts.length === 3 && parts.every(referenceId) ? parts[0] : undefined;
    return id ? { source: 'materialPlan', id } : undefined;
  }
  const valueId = referenceId(value);
  if (key === 'party' ? typeof value !== 'string' || !value.trim() : !valueId) return;
  if (valueId && direct[key]) return { source: direct[key], id: valueId };
  const link = (owner as SupplyReferenceOwner | undefined)?.referenceKeys?.[key];
  if (!link || !referenceId(link.id) || !targets(kind, key).includes(link.source)) return;
  const parent = ['purchaseId', 'productionId', 'mpsLineId', 'party'].includes(key)
    || (key === 'sourceId' && ['fabricPurchase', 'accessoryPurchase'].includes(link.source));
  if (!parent && link.id !== valueId) return;
  return { source: link.source, id: link.id };
}

type Binding<Row> = {
  slot: string; label: string; source: string;
  id: (row: Row) => string | null | undefined;
  enabled: () => boolean;
};

/** 一列来源一次批读。只为当前可见、有真实关联的行加载，不进入业务数据或列偏好。 */
export function useSupplyColumns<Row>(
  rows: () => readonly Row[], bindings: Binding<Row>[], view: 'list' | 'detail' = 'detail'
) {
  const groups = bindings.map((binding) => {
    const enabled = computed(() => binding.enabled() && rows().some(row => !!referenceId(binding.id(row))));
    const { columns } = useReferenceFields<Row>({
      ...binding, view, rows, enabled: () => enabled.value, id: row => referenceId(binding.id(row)),
    });
    return computed(() => enabled.value ? columns.value.map(column => ({
      ...column,
      configurable: false,
      headerValue: (row: object) => column.headerValue(row as Row),
      companyDisplay: (row: object) => column.companyDisplay(row as Row),
    })) : []);
  });
  return computed(() => groups.flatMap(group => group.value));
}

export function supplyBindings<Row>(
  kind: string, keys: string[], visible: (key: string) => boolean,
  resolve: (row: Row, key: string) => SupplyReference | undefined
): Binding<Row>[] {
  return keys.flatMap(key => {
    const sources = targets(kind, key);
    return sources.map(source => ({
      slot: key + source,
      label: sources.length > 1
        ? (key === 'originalId' ? '原' : '') + (sourceLabels[source] ?? configs[source.slice(6)]?.title ?? labels[key])
        : labels[key],
      source,
      enabled: () => visible(key),
      id: (row: Row) => {
        const link = resolve(row, key);
        return link?.source === source ? link.id : undefined;
      },
    }));
  });
}

export function useSupplyListReferences(
  kind: string, rows: () => readonly SupplyRow[], visible: (key: string) => boolean,
  allowed: (row: SupplyRow, key: string) => boolean = () => true
) {
  const bindings = supplyBindings<SupplyRow>(kind, configs[kind].read, visible, (row, key) =>
    allowed(row, key) ? supplyReference(kind, key, row[key], row) : undefined);
  const columns = useSupplyColumns(rows, bindings, 'list');
  // 列表由服务端分页，源字段只读，不将它们当成本单查询字段提交。
  return computed(() => columns.value.map(column => ({ ...column, headerQuery: 'resize' as const })));
}

export function referenceText(columns: readonly { title: string; companyDisplay(row: object): string }[], row?: object) {
  if (!row) return '';
  return columns.flatMap(column => {
    const value = column.companyDisplay(row);
    return value && value !== '—' ? [column.title + '：' + value] : [];
  }).join(' · ');
}
