import Decimal from 'decimal.js';
import { displayDecimal } from '/@/lib/decimal';
import { useUserStore } from '/@/store/modules/system/user';
import type { Packaging } from '/@/api/business/sales/packaging/packaging-model';
import type { Visible } from '/@/components/business/design/page-design';

export const resource = 'salesPackaging';

/** 历史只显示本版留存且当前可见的方案字段。包装物列按行单独展示。 */
export function historyFields(row: Packaging, fields: Visible[]) {
  return fields.filter(({ field }) => field.active && !field.anchor.startsWith('rows.') && row.extensions?.[field.code]?.length);
}

export const titles: Record<string, string> = {
  code: '方案编码',
  materialTotal: '每箱包装物合计',
  lines: '包装物',
  materialId: '包装物料',
  usageQty: '每箱用量',
  unitPrice: '材料单价',
  lineAmount: '材料金额',
  lineRemark: '包装物说明',
  name: '方案名称',
  customerId: '客户',
  supplierId: '箱材供应商',
  packMethod: '包装方式',
  qtyStart: '起始件数',
  qtyEnd: '截止件数',
  lowLimit: '短装率 (%)',
  upLimit: '溢装率 (%)',
  capacity: '每箱件数',
  boxType: '包材类型',
  unit: '箱规单位',
  length: '箱长',
  width: '箱宽',
  height: '箱高',
  basePrice: '基准单价',
  formula: '箱价公式',
  remark: '包装说明',
  disabledFlag: '状态',
  boxPrice: '每箱单价',
  orderQty: '订单件数',
  minimumQty: '最低件数',
  maximumQty: '最高件数',
  difference: '装箱差量',
  boxCount: '用箱数',
  totalPrice: '箱材金额',
  createBy: '创建人',
  createTime: '创建时间',
  updateBy: '更新人',
  updateTime: '更新时间',
};
export const methods = ['混款混色', '混款混码', '混款混色混码', '单色单码', '混色混码'].map((label, i) => ({ value: i + 1, label }));
export const types = [
  { value: 1, label: '纸箱' },
  { value: 2, label: '天地板' },
];
export const units = ['cm', 'in', 'mm'].map((value) => ({ value, label: value }));
export const decimals = new Set([
  'usageQty',
  'unitPrice',
  'lineAmount',
  'materialTotal',
  'qtyStart',
  'qtyEnd',
  'lowLimit',
  'upLimit',
  'length',
  'width',
  'height',
  'basePrice',
  'boxPrice',
  'orderQty',
  'minimumQty',
  'maximumQty',
  'difference',
  'boxCount',
  'totalPrice',
]);
export const main = ['name', 'customerId', 'packMethod', 'qtyStart', 'qtyEnd', 'lowLimit', 'upLimit', 'remark'] as const;
export const pricing = ['supplierId', 'boxType', 'capacity', 'unit', 'length', 'width', 'height', 'basePrice', 'formula'] as const;
export const writable = [...main, ...pricing];
export const required = (key: string) => !['customerId', 'supplierId', 'remark'].includes(key);
export const labelKey = (key: string) =>
  (({ customerId: 'customerName', supplierId: 'supplierName', createBy: 'createByName', updateBy: 'updateByName' }) as Record<string, string>)[key] ||
  key;

export function usePackagingAccess() {
  const user = useUserStore();
  const can = (key: string) => user.permissionsReady && user.hasPermission('sales:packaging:query') && user.hasPermission('sales:packaging:' + key);
  const view = (key: string) =>
    can('query') &&
    user.canViewField(resource, key) &&
    (key !== 'customerId' || (user.hasPermission('customer:archive:query') && user.canViewField('customer', 'name'))) &&
    (key !== 'supplierId' || (user.hasPermission('partner:supplier:query') && user.canViewField('partnerSupplier', 'name')));
  const edit = (key: string, create = false) => view(key) && user.canEditField(create ? resource + 'Create' : resource, key);
  return { can, view, edit };
}

export function display(key: string, value: unknown) {
  if (value == null || value === '') return '—';
  if (key === 'packMethod') return methods.find((x) => x.value === value)?.label || '—';
  if (key === 'boxType') return types.find((x) => x.value === value)?.label || '—';
  if (key === 'disabledFlag') return value ? '停用' : '启用';
  return decimals.has(key) ? displayDecimal(String(value)) : String(value);
}
export function tolerance(row: Packaging, packed?: string | null) {
  if (!packed || row.minimumQty == null || row.maximumQty == null) return '';
  const qty = new Decimal(packed);
  if (qty.lt(row.minimumQty)) return '低于下限';
  if (qty.gt(row.maximumQty)) return '超过上限';
  return '在允许范围内';
}
export function changes(draft: Partial<Packaging>, old: Packaging | undefined, write: (key: string) => boolean) {
  const body: Record<string, unknown> = old ? { id: old.id, version: old.version } : {};
  for (const key of writable) {
    if (!write(key)) continue;
    const value = draft[key];
    if ((value ?? null) !== (old?.[key] ?? null)) body[key] = value ?? null;
  }
  return body;
}

/** 同名客户各自按原主键分组，不把名称当关联键。 */
export function schemeTree(rows: Packaging[]) {
  const grouped = new Map<string, { title: string; value: string; children: { title: string; value: string }[] }>();
  for (const row of rows) {
    const value = row.customerId ? 'customer:' + row.customerId : 'general';
    const group = grouped.get(value) ?? { value, title: row.customerName || '通用方案', children: [] as { title: string; value: string }[] };
    group.children.push({ title: [row.code, row.name].filter(Boolean).join(' · '), value: 'scheme:' + row.id });
    grouped.set(value, group);
  }
  return [...grouped.values()];
}
/** 仅提交原行标识和发生变化的有权字段。 */
export function lineChanges(draft: Packaging['lines'], old: Packaging['lines'], write: (key: string) => boolean) {
  const previous = new Map(old?.map((row) => [row.id, row]));
  return (draft ?? []).map((row) => {
    const source = row.id ? previous.get(row.id) : undefined;
    const output: Record<string, unknown> = source ? { id: source.id } : { materialId: row.materialId };
    if (write('usageQty') && row.usageQty !== source?.usageQty) output.usageQty = row.usageQty;
    if (write('lineRemark') && row.lineRemark !== source?.lineRemark) output.lineRemark = row.lineRemark ?? '';
    return output;
  });
}
