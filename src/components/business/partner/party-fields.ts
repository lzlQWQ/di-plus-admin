import { computed, type ComputedRef } from 'vue';
import { useUserStore } from '/@/store/modules/system/user';
import { useReferenceFields, type ReferenceColumn } from '/@/components/business/design/reference-fields';
import { bindExtraColumns, designColumns, extraColumns, rememberDefaults } from '/@/components/business/design/company-order';
import { useReferenceTable, type ReferenceTable } from '/@/components/business/design/reference-table';
import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
import type { Id } from '/@/types/id';
import { canReference } from '/@/components/business/partner/reference';

export const partySources = {
  CUSTOMER: { label: '客户', source: 'customer' },
  SUPPLIER: { label: '供应商', source: 'partnerSupplier' },
  FACTORY: { label: '加工厂', source: 'partnerFactory' },
} as const;

type Party = keyof typeof partySources;
export function partySource(type?: string) {
  if (type === 'FACTORY' || type === 'SUPPLIER' || type === 'CUSTOMER') return partySources[type];
}

export function canReadParty(type: Party) {
  if (type !== 'CUSTOMER') return canReference(type === 'FACTORY' ? 'factory' : 'supplier');
  const user = useUserStore();
  return user.hasPermission('customer:archive:query') && user.canViewField('customer', 'name');
}

interface PartyRow {
  partnerType?: string;
  partnerId?: Id;
}

/** 同一页可有多种往来单位。同一字符串主键不能跨档案取值。 */
export function usePartyFields<Row extends PartyRow>(
  rows: () => readonly Row[],
  allowed: (type: Party) => boolean,
  permitsRow: (row: Row) => boolean = () => true
) {
  const groups = (Object.keys(partySources) as Party[]).map((type) => {
    const info = partySources[type];
    const enabled = () => allowed(type) && canReadParty(type);
    const match = (row: Row) => row.partnerType === type && permitsRow(row);
    const fields = useReferenceFields<Row>({
      ...info,
      slot: info.source,
      enabled,
      rows: () => rows().filter(match),
      id: (row) => match(row) ? row.partnerId : undefined,
    });
    return { fields, enabled };
  });
  return computed(() => groups.flatMap(({ fields, enabled }) =>
    enabled() && !fields.failed.value && !fields.loading.value ? fields.columns.value : []
  ));
}

/** 只将引用列的键、标题与宽度交给个人列设置。公司设计继续接收原列，查询和导出不带引用列。 */
export function usePartyTable<Row extends object, Column extends TableColumn>(
  original: () => Column[],
  arranged: () => readonly { dataIndex?: string; personalOrder?: boolean }[],
  references: () => Record<string, readonly ReferenceColumn<Row>[]>,
  layoutReady: () => boolean = () => true
): ReferenceTable & { settings: ComputedRef<Column[]> } {
  // 财务表沿用独立的列设置数组，转发原表授权的本地扩展，引用列由共享表格逻辑管理。
  const settings = computed(() => rememberDefaults(original().map((column) => ({ ...column })), designColumns(original())));
  const grouped = computed(references);
  bindExtraColumns(() => settings.value, () => extraColumns(original()));
  const table = useReferenceTable(
    () => settings.value,
    () => ({ referencesReady: layoutReady(), arranged: arranged() }),
    () => arranged().flatMap(native => {
      const extra = native.dataIndex && grouped.value[native.dataIndex];
      return extra ? [native, ...extra.map(column => ({ ...column, headerQuery: 'resize' as const }))] : [native];
    })
  );
  return { ...table, settings };
}
