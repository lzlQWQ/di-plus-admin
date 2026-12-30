import { computed } from 'vue';
import { access, type ProgressRow } from '/@/api/business/progress/progress-model';
import type { Module } from '/@/components/business/design/modules';
import { useReferenceFields } from '/@/components/business/design/reference-fields';
import { useUserStore } from '/@/store/modules/system/user';

type Link = {
  source: Module;
  label: string;
  key: 'orderId' | 'supplierId' | 'materialId' | 'productionId' | 'requisitionId';
  fields: ('orderNo' | 'supplierName' | 'itemCode' | 'itemName' | 'productionNo' | 'requisitionNo')[];
  accessory?: boolean;
};

const links: Link[] = [
  { source: 'fabricPurchase', label: '面料采购单', key: 'orderId', fields: ['orderNo'], accessory: false },
  { source: 'accessoryPurchase', label: '辅料采购单', key: 'orderId', fields: ['orderNo'], accessory: true },
  { source: 'partnerSupplier', label: '供应商', key: 'supplierId', fields: ['supplierName'] },
  { source: 'materialItem', label: '面料档案', key: 'materialId', fields: ['itemCode', 'itemName'], accessory: false },
  { source: 'materialAccessory', label: '辅料档案', key: 'materialId', fields: ['itemCode', 'itemName'], accessory: true },
  { source: 'productionOrder', label: '生产订单', key: 'productionId', fields: ['productionNo'] },
  { source: 'fabricRequisition', label: '面料申购单', key: 'requisitionId', fields: ['requisitionNo'], accessory: false },
  { source: 'accessoryRequisition', label: '辅料申购单', key: 'requisitionId', fields: ['requisitionNo'], accessory: true },
];

export function useProgressReferences(options: {
  rows: () => readonly ProgressRow[];
  view: 'list' | 'detail';
  enabled: () => boolean;
  includePurchase: () => boolean;
  visible?: (field: string) => boolean;
}) {
  const user = useUserStore();
  // 合并页的列权限是两类来源的并集。逐行回显要复核该行自己的来源和对应采购字段。
  const references = links.map(({ source, key, label, fields, accessory }) => {
    function readable(flag: boolean) {
      const { view } = access(user, () => flag);
      return computed(() => (accessory == null || accessory === flag) && view('accessoryFlag')
        ? fields.filter(field => view(field) && (!options.visible || options.visible(field))) : []);
    }
    const fabric = readable(false);
    const accessoryFields = readable(true);
    const id = (row: ProgressRow) => {
      if (!row[key] || typeof row.accessoryFlag !== 'boolean') return;
      const visible = row.accessoryFlag ? accessoryFields.value : fabric.value;
      // 单号和名称只核验授权后的显示值。多来源生产分摊没有唯一键时，不能按单号补查。
      return visible.some((field) => !!row[field]) ? row[key] : undefined;
    };
    const projection = useReferenceFields<ProgressRow>({
      source,
      slot: key === 'orderId' ? 'progressOrder' : key,
      label,
      view: options.view,
      rows: options.rows,
      id,
      enabled: () => options.enabled() && (key !== 'orderId' || options.includePurchase()) && options.rows().some((row) => !!id(row)),
    });
    return { id, projection };
  });
  const columns = computed(() => references.flatMap(({ projection }) => projection.columns.value));
  function fields(row: ProgressRow) {
    return references.flatMap(({ id, projection }) => !id(row) ? [] : projection.columns.value.map((column) => ({
      key: column.key,
      label: column.title,
      value: column.companyDisplay(row),
    })));
  }
  return { columns, fields };
}
