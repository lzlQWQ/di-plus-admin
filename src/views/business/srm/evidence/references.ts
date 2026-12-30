import { computed } from 'vue';
import { config, financeKinds, useFinanceAccess } from '/@/api/business/finance/finance-model';
import { canView } from '/@/api/business/cooperation/cooperation-api';
import { sourceAllowed } from '/@/api/business/progress/progress-model';
import { pricingAccess } from '/@/components/business/material/pricing/rules';
import type { EvidenceRow } from '/@/api/business/srm/evidence/evidence-model';
import { useSrmReference } from '/@/components/business/srm/references';
import { useUserStore } from '/@/store/modules/system/user';

// 与原单核对入口使用同一白名单。采购行及财务流水的 row.id 不是主单 ID。
const sources = [
  ['FABRIC_PURCHASE', 'fabricPurchase', '面料采购单'],
  ['ACCESSORY_PURCHASE', 'accessoryPurchase', '辅料采购单'],
  ['MATERIAL_PRICING', 'materialPricing', '采购价'],
  ['FabricQuality', 'supplyFabricQuality', '面料质检'],
  ['AccessoryQuality', 'supplyAccessoryQuality', '辅料质检'],
  ['Quality', 'supplyQuality', '来料质检'],
  ['order', 'sampleOrder', '样品订单'],
  ['schedule', 'sampleSchedule', '样板排期'],
  ['review', 'sampleReview', '样衣评审'],
  ['process', 'cooperationProcess', '外协加工单'],
  ['buy', 'cooperationBuy', '成品外购单'],
  ['material', 'cooperationMaterial', '物料加工单'],
  ...financeKinds.filter((kind) => kind.startsWith('payable') || kind === 'payout' || kind === 'prepayment')
    .map((kind) => [kind, config(kind).resource, config(kind).title] as const),
] as const;

export function evidenceSource(kind?: string) {
  return sources.find(([key]) => key === kind)?.[1];
}

export function useEvidenceColumns(rows: () => readonly EvidenceRow[], enabled: () => boolean) {
  const user = useUserStore();
  const groups = sources.map(([kind, source, title]) => {
    const matches = (row: EvidenceRow) => row.sourceKind === kind && !!row.sourceId;
    function mayRead() {
      if (kind === 'FABRIC_PURCHASE' || kind === 'ACCESSORY_PURCHASE') return sourceAllowed(user, kind === 'ACCESSORY_PURCHASE');
      if (kind === 'MATERIAL_PRICING') return pricingAccess(user).can('query');
      if (kind === 'process' || kind === 'buy' || kind === 'material') return canView(kind, 'number');
      const finance = financeKinds.find((value) => value === kind);
      return finance ? useFinanceAccess(finance).view('number') : user.canViewField(source, 'number');
    }
    return useSrmReference<EvidenceRow>({
      source, slot: 'evidence', label: '当前' + title,
      enabled: () => enabled() && rows().some(matches) && mayRead(),
      rows: () => rows().filter(matches), id: (row) => matches(row) ? row.sourceId : undefined,
    });
  });
  return computed(() => groups.flatMap((group) => group.value));
}
