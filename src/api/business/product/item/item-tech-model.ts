import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
import type { DetailRow } from '/@/components/business/design/row-columns';
import { canReadItem, canEditItemStage, type Item } from './item-model';
import { displayDecimal } from '/@/lib/decimal';

export const techTitles = {
  consumption: '配色分码与单价',
  pack: '包装',
  wash: '洗唛',
  fee: '其他费用',
  standard: '标准包装',
  customs: '报关资料',
  paper: '纸样',
  pattern: '图样',
};
export type TechGroup = keyof typeof techTitles;
export const techGroups = Object.keys(techTitles) as TechGroup[];
export const techSection = (group: TechGroup) => 'tech' + group[0].toUpperCase() + group.slice(1);
export const techResource = (group: TechGroup) => 'productItemTech' + group[0].toUpperCase() + group.slice(1);

const columns = {
  consumption: ['materialLineId', 'schemeName', 'styleColor', 'styleSize', 'colorNumber', 'specName', 'quantity', 'lossRate', 'price', 'remark'],
  pack: ['name', 'picture', 'remark'],
  wash: ['name', 'code', 'country', 'composition', 'washSymbol', 'picture', 'remark'],
  standard: ['schemeName', 'name', 'styleColor', 'packPartId', 'issueQty', 'price', 'remark'],
  customs: ['country', 'code', 'name', 'englishName', 'customsUnit', 'styleColor', 'tagRate', 'formula', 'remark'],
  paper: ['schemeName', 'code', 'name', 'paperDate', 'picture', 'paperFile', 'remark'],
  pattern: ['code', 'name', 'paperId', 'picture', 'processRemark', 'price', 'remark'],
  fee: ['name', 'price', 'remark'],
} as const;
export type TechKey = (typeof columns)[TechGroup][number];
export type TechRow = DetailRow &
  Partial<Record<TechKey, string | null>> & { pictureFile?: UploadPreviewFile; paperFileInfo?: UploadPreviewFile; clearFields?: TechKey[] };
export type TechSheet = { version: number; rows: TechRow[]; approvedFlag?: boolean | null };
type Field = {
  title: string;
  width: number;
  maxlength?: number;
  kind?: 'select' | 'decimal' | 'image' | 'file' | 'date';
  required?: boolean;
};
const fields: Record<TechKey, Field> = {
  materialLineId: { title: '款号用料', kind: 'select', width: 254, required: true },
  schemeName: { title: '配色方案', maxlength: 120, width: 156 },
  styleColor: { title: '款色', kind: 'select', width: 168 },
  styleSize: { title: '款码', kind: 'select', width: 148 },
  colorNumber: { title: '物料色号', kind: 'select', width: 180 },
  specName: { title: '物料规格', kind: 'select', width: 182 },
  quantity: { title: '用量', kind: 'decimal', width: 152 },
  lossRate: { title: '损耗率（%）', kind: 'decimal', width: 160 },
  price: { title: '用料单价', kind: 'decimal', width: 176 },
  name: { title: '名称', maxlength: 120, width: 248, required: true },
  code: { title: '洗唛编码', maxlength: 80, width: 168 },
  country: { title: '国家地区', maxlength: 100, width: 168 },
  issueQty: { title: '配发件数', kind: 'decimal', width: 146 },
  packPartId: { title: '包装子款', kind: 'select', width: 210 },
  washSymbol: { title: '洗涤图示名称', maxlength: 120, width: 182 },
  composition: { title: '面料成分', maxlength: 300, width: 230 },
  englishName: { title: '英文品名', maxlength: 200, width: 230 },
  customsUnit: { title: '报关单位', maxlength: 40, width: 126, required: true },
  tagRate: { title: '吊牌费率（%）', kind: 'decimal', width: 166 },
  formula: { title: '报关换算公式', maxlength: 300, width: 260 },
  paperDate: { title: '制版日期', kind: 'date', width: 168 },
  paperFile: { title: '纸样原文件', kind: 'file', width: 236 },
  paperId: { title: '关联纸样', kind: 'select', width: 232 },
  processRemark: { title: '工艺要求', maxlength: 300, width: 240 },
  picture: { title: '图片', kind: 'image', width: 124 },
  remark: { title: '说明', maxlength: 300, width: 310 },
};
export function techColumns(group: TechGroup) {
  return columns[group].map((key) => {
    const field = fields[key];
    const required =
      field.required ||
      (key === 'price' && group === 'fee') ||
      (group === 'standard' && ['schemeName', 'styleColor'].includes(key)) ||
      (group === 'customs' && ['country', 'code'].includes(key)) ||
      (group === 'paper' && ['schemeName', 'code'].includes(key)) ||
      (group === 'pattern' && key === 'code');
    let title = field.title;
    if (key === 'name') title = techTitles[group] + '名称';
    if (key === 'price' && group === 'fee') title = '金额';
    if (group === 'standard') {
      if (key === 'price') title = '成品价';
      if (key === 'schemeName') title = '包装分类';
    }
    if (group === 'customs' && key === 'code') title = '税号';
    if (group === 'customs' && key === 'name') title = '报关品名';
    if ((group === 'paper' || group === 'pattern') && key === 'code') title = techTitles[group] + '编号';
    if (group === 'paper' && key === 'schemeName') title = '纸样分类';
    if (group === 'pattern' && key === 'price') title = '图样单价';
    return { ...field, dataIndex: key, key, title: title + (required ? ' *' : ''), required };
  });
}
export type TechRight = (key: TechKey) => boolean;
type Access = Pick<
  ReturnType<typeof import('/@/store/modules/system/user').useUserStore>,
  'permissionsReady' | 'hasPermission' | 'canEditField' | 'canViewField'
>;
export function techRights(user: Access, group: TechGroup, item?: Pick<Item, 'designFlag'>) {
  const resource = techResource(group);
  const query =
    canReadItem(user, item) &&
    user.hasPermission('product:item:techQuery') &&
    (group !== 'consumption' || user.canViewField('productItem', 'materials'));
  const statusVisible = query && ((group !== 'fee' && group !== 'pack' && group !== 'paper') || user.canViewField(resource, 'approvedFlag'));
  const save = statusVisible && canEditItemStage(user, item ?? {}) && user.hasPermission('product:item:update') && user.hasPermission('product:item:techSave');
  const source = (key: TechKey) => {
    if (key === 'packPartId') {
      return user.canViewField('productItem', 'parts') && (user.canViewField('productItem', 'code') || user.canViewField('productItem', 'name'));
    }
    if (key === 'paperId') return ['code', 'name', 'approvedFlag'].every((field) => user.canViewField('productItemTechPaper', field));
    if (key === 'styleColor') return user.canViewField('productItem', 'colors');
    if (key === 'styleSize') return user.canViewField('productItem', 'sizes');
    if (['materialLineId', 'specName', 'colorNumber'].includes(key)) return user.canViewField('productItem', 'materials');
    return true;
  };
  const view = (key: TechKey) => query && columns[group].some((field) => field === key) && user.canViewField(resource, key) && source(key);
  const write = (key: TechKey, adding: boolean) => save && view(key) && user.canEditField(resource + (adding ? 'Create' : ''), key);
  const reviewable = (group === 'pack' || group === 'fee' || group === 'paper') && statusVisible && columns[group].every(view);
  return {
    view,
    write,
    save,
    statusVisible,
    visible: columns[group].some(view),
    // 旧主包装未写过组成行；有子款的行再由表格单独核对关联修改权。
    canRemove: columns[group].every((key) => key === 'packPartId' || write(key, false)),
    approve: reviewable && user.hasPermission('product:item:' + group + 'Approve'),
    revoke: reviewable && user.hasPermission('product:item:' + group + 'Revoke'),
  };
}
export function canAddTech(group: TechGroup, right: TechRight) {
  return (
    techColumns(group).every((column) => !column.required || right(column.key)) &&
    (group !== 'consumption' || right('styleColor') || right('styleSize'))
  );
}

export function techOptions(item: Item, row: TechRow, key: TechKey) {
  const variants = key === 'styleColor' ? item.colors : item.sizes;
  const materials = item.materials || [];
  const source = materials.find((m) => m.id && m.id === row.materialLineId)?.snapshot;
  switch (key) {
    case 'styleColor':
    case 'styleSize':
      return (variants || [])
        .filter((r) => r.code && (!r.disabledFlag || row[key] === r.code))
        .map((r) => ({ value: r.code, label: [r.code, r.name].filter(Boolean).join(' · ') }));
    case 'materialLineId':
      return materials.flatMap((m, i) => {
        const label = [
          m.snapshot?.code,
          m.snapshot?.name,
          m.usageName,
          m.styleColor && '款色 ' + m.styleColor,
          m.styleSize && '款码 ' + m.styleSize,
          m.specName,
          m.colorNumber && '料色 ' + m.colorNumber,
        ]
          .filter(Boolean)
          .join(' · ');
        return m.id && label && m.snapshot ? [{ value: m.id, label: i + 1 + ' · ' + label }] : [];
      });
    case 'colorNumber':
      return (source?.colors || []).filter(Boolean).map((value) => ({ value, label: value }));
    case 'specName':
      return (source?.specs || []).flatMap((spec) =>
        spec.name ? [{ value: spec.name, label: [spec.code, spec.name].filter(Boolean).join(' · ') }] : []
      );
    default:
      return [];
  }
}

function patchValue(key: TechKey, row?: TechRow) {
  const raw = row?.[key]?.trim();
  if (!raw) return null;
  if (fields[key].kind !== 'decimal' || !/^\d+(\.\d+)?$/.test(raw)) return raw;
  return displayDecimal(raw).replace(/^0+(?=\d)/, '');
}

// 只将可写且确有差异的业务字段送回，图片预览对象、不可见旧值及其他组字段不进请求。
export function techPatch(group: TechGroup, row: TechRow, before: TechRow | undefined, right: TechRight): TechRow {
  const patch: TechRow = before ? { id: before.id } : {};
  for (const key of columns[group]) {
    if (!right(key)) continue;
    const value = patchValue(key, row);
    if (value === patchValue(key, before)) continue;
    patch[key] = value;
    if (value === null) (patch.clearFields ??= []).push(key);
  }
  return patch;
}
export function techIssue(group: TechGroup, row: TechRow, right: TechRight) {
  for (const column of techColumns(group)) {
    const key = column.key;
    if (!right(key)) continue;
    const value = row[key]?.trim();
    if (column.required && !value) return '请填写' + column.title.replace(' *', '');
    if (!value) continue;
    if (column.maxlength && value.length > column.maxlength) return column.title + '最多 ' + column.maxlength + ' 个字符';
    if (key === 'tagRate' && !/^\d{1,6}(\.\d{1,6})?$/.test(value)) return '吊牌费率应为非负数，最多 6 位整数、6 位小数';
    if (key === 'issueQty' && (!/^\d{1,10}$/.test(value) || Number(value) > 4294967295)) return '配发件数须为 0 到 4294967295 的整数';
    if (key === 'price' && !/^\d{1,14}(\.\d{1,4})?$/.test(value)) return '金额或单价应为非负数，最多 14 位整数、4 位小数';
    if (key === 'quantity' && (!/^\d{1,12}(\.\d{1,8})?$/.test(value) || !/[1-9]/.test(value))) return '用量应大于 0，最多 12 位整数、8 位小数';
    if (key === 'lossRate' && (!/^\d{1,3}(\.\d{1,8})?$/.test(value) || Number(value) > 100)) return '损耗率应为 0 至 100，最多 8 位小数';
  }
  if (group === 'consumption' && !row.styleColor && !row.styleSize && (!row.id || (right('styleColor') && right('styleSize')))) {
    return '款色和款码至少选一项';
  }
}

export function duplicateConsumption(rows: TechRow[]) {
  const seen = new Map<string, number>();
  for (const [index, row] of rows.entries()) {
    if (!row.materialLineId || !(row.styleColor || row.styleSize)) continue;
    const key = JSON.stringify([row.materialLineId, row.schemeName?.trim() || '', row.styleColor || '', row.styleSize || '']);
    const first = seen.get(key);
    if (first != null) return '第 ' + (index + 1) + ' 行与第 ' + (first + 1) + ' 行的用料、配色方案、款色和款码重复';
    seen.set(key, index);
  }
}
