import { computed } from 'vue';
import type { PricingConditions } from '/@/api/business/material/pricing/pricing-model';
import { useReferenceFields } from '/@/components/business/design/reference-fields';
import { useUserStore } from '/@/store/modules/system/user';
import { pricingAccess } from './rules';

// 物料 ID 单独不能说明面、辅料来源。原单明细、历史价和混合列表均须另有明确的类别。
export function usePricingReferences<Row extends PricingConditions>(options: {
  rows: () => readonly Row[];
  accessory: (row: Row) => boolean | undefined;
  scope?: () => boolean | undefined;
  visible: (key: 'materialId' | 'supplierId' | 'currencyId') => boolean;
  view: 'detail' | 'list';
}) {
  const access = pricingAccess(useUserStore());
  const shared = { view: options.view, rows: options.rows };
  function material(flag: boolean) {
    const source = flag ? 'materialAccessory' : 'materialItem';
    return useReferenceFields<Row>({
      ...shared, source, label: flag ? '当前辅料' : '当前面料', slot: source,
      enabled: () => {
        const scope = options.scope?.();
        return (scope == null || scope === flag) && options.visible('materialId') && access.view('materialId') && access.material(flag);
      },
      id: (row) => options.accessory(row) === flag ? row.materialId : undefined,
    });
  }
  const fabric = material(false);
  const accessory = material(true);
  const supplier = useReferenceFields<Row>({
    ...shared, source: 'partnerSupplier', label: '当前供应商', slot: 'supplier',
    enabled: () => options.visible('supplierId') && access.view('supplierId'),
    id: (row) => row.supplierId,
  });
  const currency = useReferenceFields<Row>({
    ...shared, source: 'basicCurrency', label: '当前币种', slot: 'currency',
    enabled: () => options.visible('currencyId') && access.view('currencyId'),
    id: (row) => row.currencyId,
  });
  return computed(() => [
    ...fabric.columns.value, ...accessory.columns.value, ...supplier.columns.value, ...currency.columns.value,
  ]);
}
