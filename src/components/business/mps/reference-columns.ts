import { computed } from 'vue';
import type { Module } from '/@/components/business/design/modules';
import { useReferenceFields, type ReferenceColumn } from '/@/components/business/design/reference-fields';
import type { Id } from '/@/types/id';

type Key = Id | readonly Id[] | null | undefined;
type Link<Row> = {
  source: Module | (() => Module | undefined);
  label: string;
  slot: string;
  enabled: () => boolean;
  id: (row: Row) => Key;
};

function keys(key: Key): readonly Id[] {
  if (!key) return [];
  return typeof key === 'string' ? [key] : key;
}

/** 生产、通知与检验的候选、历史行共用。仅按授权外键投影，不能把源值混入明细草稿。 */
export function useProductionReferences<Row extends object>(
  rows: () => readonly Row[],
  links: Link<Row>[],
  view: 'detail' | 'list' = 'list'
) {
  // 多选外键在批读前会展开成字符串。保留上游响应对象，避免同一批主键刷新后沿用旧值。
  const current = computed(rows);
  const groups = links.map((link) => {
    const visible = computed(() => link.enabled() && current.value.length > 0);
    const enabled = () => visible.value;
    const { columns } = useReferenceFields<Id>({
      ...link, enabled, view, rows: () => current.value.flatMap(row => keys(link.id(row))), id: id => id,
      refreshKey: () => current.value,
    });
    return computed(() => columns.value.map((column): ReferenceColumn<object> => {
      function display(row: object) {
        if (!enabled()) return '';
        const ids = keys(link.id(row as Row));
        const values = ids.map(column.headerValue);
        return values.some(Boolean) ? values.map(value => value || '—').join('、') : '';
      }
      return { ...column, headerValue: display, companyDisplay: row => display(row) || '—' };
    }));
  });
  return computed(() => groups.flatMap(group => group.value));
}

// 理化来源的采购明细、制单配码和订单色行使用后端授权返回的表头键，不能直接使用子行键。
export const physicalDocuments = {
  FabricPurchase: 'fabricPurchase',
  AccessoryPurchase: 'accessoryPurchase',
  MpsLine: 'mpsOrder',
  OrderColor: 'productionOrder',
  FabricDelivery: 'supplyFabricDelivery',
  AccessoryDelivery: 'supplyAccessoryDelivery',
  FabricQuality: 'supplyFabricQuality',
  AccessoryQuality: 'supplyAccessoryQuality',
  Inbound: 'supplyInbound',
} as const satisfies Record<string, Module>;
export function physicalDocument(type?: string) {
  if (type && Object.hasOwn(physicalDocuments, type)) return physicalDocuments[type as keyof typeof physicalDocuments];
}

export function physicalDocumentId(type: string | undefined, row: { sourceId?: Id; sourceDocumentId?: Id }) {
  if (!physicalDocument(type)) return;
  if (type === 'FabricPurchase' || type === 'AccessoryPurchase' || type === 'MpsLine' || type === 'OrderColor') return row.sourceDocumentId;
  return row.sourceId;
}

export const noticeDocuments = {
  // 生产订单是物料计划的主键，按通知候选相同的物料计划权限和可见状态读取。
  plan: 'materialPlan',
  process: 'cooperationProcess',
  material: 'cooperationMaterial',
} as const satisfies Record<string, Module>;
