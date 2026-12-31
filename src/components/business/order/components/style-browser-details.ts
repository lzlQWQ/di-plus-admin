import type { Id } from '/@/types/id';
import type { SelectOption } from '/@/types/select-option';
import type { SessionSnapshot } from '/@/lib/session-response';
import type { useUserStore } from '/@/store/modules/system/user';
import { itemApi } from '/@/api/business/product/item/item-api';
import { canCreateItem, fieldNames, itemStageAccess, type Item, type ProductOption } from '/@/api/business/product/item/item-model';
import { productStyleApi } from '/@/api/business/product/style/style-api';
import { productSizeGroupApi } from '/@/api/business/product/size-group/size-group-api';

export function styleAccess(user: ReturnType<typeof useUserStore>) {
  const view = (field: string) => user.canViewField('productItem', field);
  const edit = (field: string) => view(field) && user.canEditField('productItem', field);
  const { formal, design, editFormal } = itemStageAccess(user);
  const editable = editFormal || (design && (!formal || view('designFlag')));
  const category = view('categoryId') && user.hasPermission('product:category:query');
  const related = (field: string, resource: string, action: string) =>
    view(field) && user.hasPermission(action) && user.canViewField(resource, 'name');
  return {
    categoryCode: category && user.canViewField('productCategory', 'code'),
    categoryName: category && user.canViewField('productCategory', 'name'),
    unit: view('unitId'), year: view('productYear'), season: view('seasonId'),
    brands: related('brands', 'productBrand', 'product:brand:query'),
    designer: view('designer'),
    style: related('styleId', 'productStyle', 'product:style:query'),
    wave: view('waveId'),
    sizeGroup: related('sizeGroupId', 'productSizeGroup', 'product:sizeGroup:query'),
    add: canCreateItem(user) && edit('name'),
    update: editable && user.hasPermission('product:item:update') && Object.keys(fieldNames).some(edit),
    force: user.hasPermission('product:item:force'),
    approval: view('approvedFlag'),
    allowance: view('orderAllowedFlag'),
  };
}
type Access = ReturnType<typeof styleAccess>;
export function editableStyle(row: Item, access: Access) {
  if (!access.update || !access.approval || row.ownerSetId || row.disabledFlag || row.quoteSubmittedFlag) return false;
  if (row.approvedFlag === true) return access.force;
  return row.approvedFlag === false && access.allowance && row.orderAllowedFlag === false;
}
const fields = [
  ['categoryCode', '分类编号', 124], ['categoryName', '分类名称', 154], ['unit', '单位', 84], ['year', '年份', 84],
  ['season', '季节', 100], ['brands', '品牌', 156], ['designer', '设计师', 112], ['style', '款式风格', 128],
  ['wave', '波段', 104], ['sizeGroup', '尺码组', 150],
] as const;
export type StyleCells = Partial<Record<(typeof fields)[number][0], string | number>>;
export type CategoryLabels = ReadonlyMap<Id, { code?: string; name?: string }>;
export function styleColumns(access: Access) {
  return fields.filter(([key]) => access[key]).map(([dataIndex, title, width]) => ({ dataIndex, title, width }));
}

function optionMap(options: SelectOption[]) {
  const result = new Map<Id, string>();
  for (const { value, label } of options) {
    if (typeof value !== 'string' && !Number.isSafeInteger(value)) continue;
    const key = String(value);
    if (key && label?.trim() && label !== key) result.set(key, label);
  }
  return result;
}
const dictionaries = ['unitId', 'seasonId', 'waveId'] as const;
// 只对当前有效页中确有值且有查看权的来源各读一次。关联档案未返回名称时不显示内部主键。
export async function styleDetails(items: Item[], access: Access, session: SessionSnapshot, categories: () => CategoryLabels | undefined) {
  const authorized = { unitId: access.unit, seasonId: access.season, waveId: access.wave };
  const needsDict = dictionaries.some(key => authorized[key] && items.some(item => item[key]));
  const [dict, styles, groups] = await Promise.all([
    needsDict ? itemApi.options(session).then(response => response.data) : [],
    access.style && items.some(item => item.styleId) ? productStyleApi.queryOptions().then(response => response.data) : [],
    access.sizeGroup && items.some(item => item.sizeGroupId) ? productSizeGroupApi.queryOptions().then(response => response.data) : [],
  ]);
  const options = new Map<ProductOption['field'], Map<Id, string>>();
  for (const key of dictionaries) {
    if (authorized[key]) options.set(key, new Map(dict.filter(entry => entry.field === key).map(entry => [entry.id, entry.dataLabel])));
  }
  const style = optionMap(styles), group = optionMap(groups);
  return items.map(item => {
    const cells: StyleCells = {};
    const categoryId = item.categoryId;
    if (categoryId && access.categoryCode) Object.defineProperty(cells, 'categoryCode', {
      enumerable: true, get: () => categories()?.get(categoryId)?.code,
    });
    if (categoryId && access.categoryName) Object.defineProperty(cells, 'categoryName', {
      enumerable: true, get: () => categories()?.get(categoryId)?.name,
    });
    if (access.unit && item.unitId) cells.unit = options.get('unitId')?.get(item.unitId);
    if (access.year && Number.isSafeInteger(item.productYear)) cells.year = item.productYear;
    if (access.season && item.seasonId) cells.season = options.get('seasonId')?.get(item.seasonId);
    if (access.brands) cells.brands = item.brands?.filter(link => link.brandId && link.brandName?.trim()).map(link => link.brandName).join('、');
    if (access.designer) cells.designer = item.designer;
    if (access.style && item.styleId) cells.style = style.get(item.styleId);
    if (access.wave && item.waveId) cells.wave = options.get('waveId')?.get(item.waveId);
    if (access.sizeGroup && item.sizeGroupId) cells.sizeGroup = group.get(item.sizeGroupId);
    return cells;
  });
}
