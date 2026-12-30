import type { Rule } from '/@/api/business/product/price-ratio/price-ratio-model';
import { compareNumber, displayDecimal } from '/@/lib/decimal';

export type Resource = 'productPriceRatio' | 'productSizeTranslate';
export const labels = {
  code: '系数编码',
  link: '环节',
  noticeType: '通知类型',
  orderType: '订单类型',
  dispatchType: '派工类型',
  warehouseId: '适用车间仓库',
  categoryId: '款号分类',
  multiple: '价格系数',
  minQty: '数量下限（不含）',
  maxQty: '数量上限（含）',
  effectiveDate: '生效日期',
  specialType: '特殊类型',
  state: '状态',
  sizeCode: '尺码编码',
  translation: '译文',
  addNumber: '保留数字',
  addClothingNotes: '加服饰备注',
  createBy: '创建人',
  createTime: '创建时间',
  updateBy: '更新人',
  updateTime: '更新时间',
};
export type Field = keyof typeof labels;
export const states = ['待启用', '启用', '停用'];
export const types = ['普通', '时间', '分类', '零值'];
export const audit: Field[] = ['createBy', 'createTime', 'updateBy', 'updateTime'];
const requiredRatio: Field[] = ['dispatchType', 'warehouseId', 'categoryId', 'multiple', 'minQty', 'maxQty', 'effectiveDate', 'specialType'];
const translation: Field[] = ['sizeCode', 'translation', 'addNumber', 'addClothingNotes'];
export const limit = (key: Field) => (key === 'code' ? 32 : key === 'link' ? 20 : 50);

interface Rights {
  permissionsReady: boolean;
  hasPermission: (key: string) => boolean;
  canViewField: (resource: string, key: string) => boolean;
  canEditField: (resource: string, key: string) => boolean;
}
export function access(resource: Resource, user: Rights) {
  const ratio = resource === 'productPriceRatio';
  const title = ratio ? '价格系数' : '码制翻译';
  const prefix = ratio ? 'product:priceRatio:' : 'product:sizeTranslate:';
  const required = ratio ? requiredRatio : translation;
  const editable: Field[] = ratio ? ['code', 'link', 'noticeType', 'orderType', ...required] : required;
  const fields: Field[] = ratio ? [...editable, 'state', ...audit] : [...editable, ...audit];
  const can = (action: string) =>
    user.permissionsReady &&
    user.hasPermission(prefix + 'query') &&
    user.hasPermission(prefix + action) &&
    (!ratio ||
      (user.hasPermission('basic:warehouse:query') &&
        user.hasPermission('product:category:query') &&
        user.canViewField('basicWarehouse', 'name') &&
        user.canViewField('productCategory', 'name')));
  const view = (key: Field) => fields.includes(key) && user.canViewField(resource, key);
  const write = (key: Field, original?: Rule) =>
    editable.includes(key) &&
    view(key) &&
    can(original ? 'update' : 'add') &&
    user.canEditField(resource + (original ? '' : 'Create'), key) &&
    (!original || !ratio || (view('state') && [0, 2].includes(original.state ?? -1)));
  const permitted = (action: 'enable' | 'disable' | 'delete' | 'update', row?: Rule | null) => {
    if (!row?.id || row.version == null || !can(action)) return false;
    if (!ratio) return action === 'delete' || action === 'update';
    if (!view('state')) return false;
    return action === 'disable' ? row.state === 1 : row.state === 0 || row.state === 2;
  };
  const searchable = (ratio ? ['code', 'link', 'noticeType', 'orderType', 'dispatchType'] : ['sizeCode', 'translation']) as Field[];
  return { ratio, title, required, editable, fields, searchable, can, view, write, permitted };
}

export function display(row: Rule, key: Field): string {
  if (key === 'warehouseId') return row.warehouseName || '—';
  if (key === 'categoryId') return row.categoryName || '—';
  if (key === 'createBy') return row.createByName || '—';
  if (key === 'updateBy') return row.updateByName || '—';
  if (key === 'state') return states[row.state ?? -1] || '—';
  if (key === 'specialType') return types[row.specialType ?? -1] || '—';
  const value = row[key];
  if (value == null || value === '') return '—';
  if (typeof value === 'boolean') return value ? '是' : '否';
  if (['multiple', 'minQty', 'maxQty'].includes(key)) return displayDecimal(String(value));
  return String(value);
}

export function changes(draft: Partial<Rule>, original: Rule | undefined, keys: Field[], write: (key: Field) => boolean): Partial<Rule> {
  const result: Partial<Rule> = {};
  for (const key of keys) {
    if (!write(key)) continue;
    const value = Reflect.get(draft, key);
    const next = typeof value === 'string' ? value.trim() : value;
    const before = original && Reflect.get(original, key);
    const old = typeof before === 'string' ? before.trim() : before;
    if ((next ?? '') !== (old ?? '')) Reflect.set(result, key, next ?? '');
  }
  return result;
}

export function issue(draft: Partial<Rule>, required: Field[], check: (key: Field) => boolean) {
  for (const key of required) {
    if (!check(key)) continue;
    const value = Reflect.get(draft, key);
    if (value == null || String(value).trim() === '') return '请填写' + labels[key];
    if (key === 'multiple' && !/^\d{1,12}(\.\d{1,4})?$/.test(String(value))) return '价格系数应为非负数，整数最多 12 位，小数最多 4 位';
    if ((key === 'minQty' || key === 'maxQty') && !/^\d{1,10}(\.\d{1,6})?$/.test(String(value)))
      return labels[key] + '应为非负数，整数最多 10 位，小数最多 6 位';
  }
  if (check('maxQty') && draft.maxQty != null && (compareNumber(draft.maxQty, '0') ?? 0) <= 0) return '数量上限必须大于零';
  if ((check('minQty') || check('maxQty')) && draft.minQty && draft.maxQty && (compareNumber(draft.minQty, draft.maxQty) ?? 0) >= 0)
    return '数量下限必须小于上限';
}
