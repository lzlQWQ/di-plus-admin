import type { RuleImportRow, RuleInput } from '/@/api/business/basic/warehouse-rule/warehouse-rule-model';

export const WAREHOUSE_BUSINESS_ENUM = {
  receipt: { value: 'receipt', desc: '采购收货' },
  fabricpick: { value: 'fabricpick', desc: '外协领面料' },
  accessorypick: { value: 'accessorypick', desc: '外协领辅料' },
  fabricissue: { value: 'fabricissue', desc: '加工领面料' },
  accessoryissue: { value: 'accessoryissue', desc: '加工领辅料' },
  buyin: { value: 'buyin', desc: '外购入库' },
  processin: { value: 'processin', desc: '外协入库' },
  fabricin: { value: 'fabricin', desc: '加工面料入库' },
  accessoryin: { value: 'accessoryin', desc: '加工辅料入库' },
  transfer: { value: 'transfer', desc: '库存调出' },
  transferin: { value: 'transferin', desc: '库存调入' },
  count: { value: 'count', desc: '库存盘点' },
  adjust: { value: 'adjust', desc: '库存调整' },
  otherin: { value: 'otherin', desc: '其他入库' },
  otherout: { value: 'otherout', desc: '其他出库' },
  sale: { value: 'sale', desc: '成品销售出库' },
  selfin: { value: 'selfin', desc: '成品入库' },
  roll: { value: 'roll', desc: '面料卷匹登记' },
  safety: { value: 'safety', desc: '安全库存设置' },
};

export function matchWarehouseBusiness(input: string, option?: { value?: unknown }) {
  const item = Object.values(WAREHOUSE_BUSINESS_ENUM).find((entry) => entry.value === option?.value);
  const term = input.trim().toLowerCase();
  if (!item) return false;
  if (item.value === 'selfin' && ('自制成品入库单'.includes(term) || '自制入库'.includes(term))) return true;
  // 库存调拨在规则中按调出、调入两个方向配置，也接受菜单的名称。
  const moduleName = item.value === 'transfer' || item.value === 'transferin' ? '库存调拨' : '';
  return item.desc.includes(term) || item.value.includes(term) || moduleName.includes(term);
}

export function allowsMaterialCategory(business?: string | null) {
  return (
    !!business &&
    [
      'receipt',
      'fabricpick',
      'accessorypick',
      'fabricissue',
      'accessoryissue',
      'fabricin',
      'accessoryin',
      'transferin',
      'otherin',
      'safety',
    ].includes(business)
  );
}

export const ruleFields: { key: keyof RuleInput; title: string; required?: boolean; field: keyof RuleImportRow }[] = [
  { key: 'name', field: 'name', title: '规则名称', required: true },
  { key: 'business', field: 'business', title: '业务类型', required: true },
  { key: 'departmentId', field: 'departmentName', title: '部门名称' },
  { key: 'categoryId', field: 'categoryCode', title: '物料分类编码' },
  { key: 'warehouseId', field: 'warehouseCode', title: '仓库编码', required: true },
  { key: 'priority', field: 'priority', title: '优先级' },
  { key: 'remark', field: 'remark', title: '备注' },
];
