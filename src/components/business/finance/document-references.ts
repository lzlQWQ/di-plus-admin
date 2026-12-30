import { computed } from 'vue';
import { useReferenceFields, type ReferenceColumn } from '/@/components/business/design/reference-fields';
import { partySource, usePartyFields } from '/@/components/business/partner/party-fields';
import { labelKey } from '/@/api/business/finance/finance-model';
import type { FinanceDocument } from '/@/api/business/finance/finance-api';

const sources = {
  currencyId: { source: 'basicCurrency', label: '币种' },
  accountId: { source: 'basicBankAccount', label: '银行账号' },
  advanceSalesId: { source: 'salesOrder', label: '销售单' },
  fabricPurchaseId: { source: 'fabricPurchase', label: '面料采购单' },
  accessoryPurchaseId: { source: 'accessoryPurchase', label: '辅料采购单' },
  processId: { source: 'cooperationProcess', label: '外协加工单' },
  processInId: { source: 'cooperationProcessin', label: '外协入库单' },
} as const;
type Key = keyof typeof sources;
const owners: Partial<Record<Key, string>> = {
  advanceSalesId: 'CUSTOMER',
  fabricPurchaseId: 'SUPPLIER', accessoryPurchaseId: 'SUPPLIER',
  processId: 'FACTORY', processInId: 'FACTORY',
};
function sourceKey(row: FinanceDocument, key: Key) {
  if (owners[key] && row.partnerType !== owners[key]) return;
  return row[key];
}

export function documentReference(row: FinanceDocument, key: string) {
  if (key === 'partnerId') {
    const info = partySource(row.partnerType);
    if (info && row.partnerId) return { ...info, id: row.partnerId };
    return;
  }
  if (!Object.hasOwn(sources, key)) return;
  const id = sourceKey(row, key as Key);
  if (id) return { ...sources[key as Key], id };
}

/** 财务可见性由当前单据的字段、来源操作、往来种类和已经排好的表头一同决定。 */
export function useDocumentReferences(
  rows: () => FinanceDocument[],
  visible: (field: string) => boolean,
  view: (field: string, type?: string) => boolean
) {
  const parties = usePartyFields(rows, (type) => visible('partnerId') && view('partnerType') && view('partnerId', type));
  const references = (Object.keys(sources) as Key[]).map((key) => {
    const enabled = () => visible(key) && view(key);
    const fields = useReferenceFields<FinanceDocument>({
      ...sources[key], slot: key, enabled, rows,
      id: (row) => view(key, row.partnerType) ? sourceKey(row, key) : undefined,
    });
    return { index: labelKey(key), enabled, fields };
  });
  return computed(() => {
    const groups: Record<string, readonly ReferenceColumn<FinanceDocument>[]> = { partnerName: parties.value };
    for (const { index, enabled, fields } of references) {
      if (enabled() && !fields.loading.value && !fields.failed.value) groups[index] = fields.columns.value;
    }
    return groups;
  });
}
