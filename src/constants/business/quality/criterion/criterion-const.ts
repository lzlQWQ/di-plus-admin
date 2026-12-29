import { compareNumber, displayDecimal } from '/@/lib/decimal';
import type { useUserStore } from '/@/store/modules/system/user';
import type { Id } from '/@/types/id';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { CriterionKind, CriterionFields, PhysicalType, QualityCriterionVO } from '/@/api/business/quality/criterion/criterion-model';

export const resource = 'qualityCriterion';
export const kinds: Record<CriterionKind, string> = {
  CATEGORY: '项目类别',
  ITEM: '检验项目',
  LEVEL: '级别值域',
  CRAFT: '工艺节点',
  CONTENT: '检验内容',
  BAD: '不良定义',
};
export const parents: Partial<Record<CriterionKind, CriterionKind>> = { ITEM: 'CATEGORY', LEVEL: 'ITEM', CONTENT: 'CRAFT', BAD: 'CONTENT' };
export const kindOptions = Object.entries(kinds).map(([value, desc]) => ({ value, desc }));
const physicalTypes: Record<PhysicalType, string> = { FABRIC: '面料', ACCESSORY: '辅料', FINISHED: '成品' };
export const physicalOptions = Object.entries(physicalTypes).map(([value, desc]) => ({ value, desc }));
export const audit = ['createBy', 'createTime', 'updateBy', 'updateTime'] as const;
export const editable = [
  'kind',
  'parentId',
  'extraParentIds',
  'name',
  'nameEn',
  'sortOrder',
  'accepted',
  'physicalType',
  'physicalMin',
  'physicalMax',
  'remark',
] as const;
export const fields = [...editable, 'disabledFlag', ...audit] as const;
export type Field = keyof CriterionFields;
export type Column = (typeof fields)[number];
export const labels: Record<Column, string> = {
  name: '名称',
  nameEn: '英文名称',
  kind: '类型',
  parentId: '所属上级',
  extraParentIds: '其他上级',
  sortOrder: '顺序',
  accepted: '合格级别',
  physicalType: '默认物测类别',
  physicalMin: '物测下限',
  physicalMax: '物测上限',
  remark: '备注',
  disabledFlag: '状态',
  createBy: '创建人',
  createTime: '创建时间',
  updateBy: '更新人',
  updateTime: '更新时间',
};
export function display(row: Partial<QualityCriterionVO>, key: Column) {
  if (key === 'kind') return (row.kind && kinds[row.kind]) || '—';
  if (key === 'physicalType') return (row.physicalType && physicalTypes[row.physicalType]) || '—';
  if (key === 'physicalMin' || key === 'physicalMax') return displayDecimal(row[key]);
  if (key === 'parentId') return row.parentName || '—';
  if (key === 'extraParentIds') return row.extraParentNames?.join('、') || '—';
  if (key === 'accepted') return row.accepted == null ? '—' : row.accepted ? '是' : '否';
  if (key === 'disabledFlag') return row.disabledFlag == null ? '—' : row.disabledFlag ? '停用' : '启用';
  if (key === 'createBy' || key === 'updateBy') return row[key === 'createBy' ? 'createByName' : 'updateByName'] || '—';
  return row[key]?.toString() ?? '—';
}
type Access = Pick<ReturnType<typeof useUserStore>, 'hasPermission' | 'canEditField' | 'canViewField' | 'permissionsReady'>;
export function criterionAccess(user: Access) {
  const can = (action: string) =>
    user.permissionsReady && user.hasPermission('quality:criterion:query') && user.hasPermission('quality:criterion:' + action);
  const view = (key: string) =>
    can('query') &&
    user.canViewField(resource, key) &&
    (key !== 'extraParentIds' || user.canViewField(resource, 'parentId')) &&
    (!['parentId', 'extraParentIds'].includes(key) || (user.canViewField(resource, 'kind') && user.canViewField(resource, 'name')));
  const write = (key: Field, adding: boolean) =>
    can(adding ? 'add' : 'update') &&
    view(key) &&
    (adding || key !== 'kind') &&
    (!['parentId', 'extraParentIds'].includes(key) || view('disabledFlag')) &&
    user.canEditField(adding ? 'qualityCriterionCreate' : resource, key);
  const statusAllowed = (row?: QualityCriterionVO) =>
    can('status') &&
    view('parentId') &&
    view('disabledFlag') &&
    user.canEditField(resource, 'disabledFlag') &&
    row?.disabledFlag != null &&
    row.version != null;
  const treeAllowed = (kind?: CriterionKind) =>
    (kind === 'CATEGORY' || kind === 'CRAFT') &&
    view('disabledFlag') &&
    (['kind', 'name', 'parentId', 'nameEn', 'sortOrder', 'remark'] as const).every((key) => write(key, true)) &&
    write(kind === 'CATEGORY' ? 'accepted' : 'extraParentIds', true);
  return { can, view, write, statusAllowed, treeAllowed };
}
const treeLimit = 200;
export class TreeWarning extends Error {}

/** 完整反查两层，不沿用列表筛选。共享下级只计一次，任何残缺、树外关联或版本变化都不可提交。 */
export async function previewTree(
  root: QualityCriterionVO,
  children: (id: Id, pageNum: number) => Promise<PageResultModel<QualityCriterionVO>>,
  valid: () => boolean
) {
  const invalid = '来源已变化或不可见，请刷新后重试';
  // 每页条数由公司配置决定，整树条数上限与系统允许的分页大小相互独立。
  async function allChildren(id: Id) {
    const list: QualityCriterionVO[] = [];
    let total: number | undefined;
    for (let pageNum = 1; valid(); pageNum++) {
      const page = await children(id, pageNum);
      const count = Number(page.total);
      if (count >= treeLimit) throw new TreeWarning('整树最多复制 200 项，含根节点');
      if (!Number.isInteger(count) || (total != null && total !== count) || (page.pageNum != null && Number(page.pageNum) !== pageNum))
        throw new TreeWarning(invalid);
      total = count;
      list.push(...page.list);
      if (list.length === total) return list;
      if (!page.list.length || list.length > total) throw new TreeWarning(invalid);
    }
    return [];
  }
  if (
    !root.name ||
    !root.id ||
    root.version == null ||
    !['CATEGORY', 'CRAFT'].includes(root.kind ?? '') ||
    root.parentId ||
    root.extraParentIds?.length ||
    root.disabledFlag !== false
  )
    throw new TreeWarning(invalid);
  const rows = new Map([[root.id, root]]);
  let layer = [root];
  for (let depth = 1; depth <= 2 && layer.length; depth++) {
    const previous = new Set(layer.map((row) => row.id));
    const next = new Map<Id, QualityCriterionVO>();
    // 限制并发，避免上级较多时瞬间发起大量查询。
    for (let start = 0; start < layer.length; start += 4) {
      if (!valid()) return [];
      const batch = layer.slice(start, start + 4);
      const pages = await Promise.all(batch.map((row) => allChildren(row.id)));
      if (!valid()) return [];
      for (const [index, items] of pages.entries()) {
        if (new Set(items.map((row) => row.id)).size !== items.length) throw new TreeWarning(invalid);
        for (const row of items) {
          if (!row.id || !row.name || row.version == null || !row.kind || parents[row.kind] !== batch[index].kind || rows.has(row.id))
            throw new TreeWarning(invalid);
          if (row.disabledFlag !== false) throw new TreeWarning('来源含停用或状态不可见的参数，请核对后再复制');
          const links = [row.parentId, ...(row.extraParentIds ?? [])];
          if (new Set(links).size !== links.length || !links.includes(batch[index].id) || links.some((id) => !id || !previous.has(id)))
            throw new TreeWarning('来源含树外上级或重复引用，请先核对共享关系');
          if (next.has(row.id) && next.get(row.id)?.version !== row.version) throw new TreeWarning(invalid);
          next.set(row.id, row);
          if (rows.size + next.size > treeLimit) throw new TreeWarning('整树最多复制 200 项，含根节点');
        }
      }
    }
    layer = [...next.values()];
    for (const row of layer) rows.set(row.id, row);
  }
  return [...rows.values()];
}
export function mandatory(kind?: CriterionKind): Field[] {
  return kind && parents[kind] ? ['kind', 'name', 'parentId'] : ['kind', 'name'];
}
export function applies(key: Field, kind?: CriterionKind) {
  if (key === 'extraParentIds') return kind === 'CONTENT' || kind === 'BAD';
  if (key === 'physicalType' || key === 'physicalMin' || key === 'physicalMax') return kind === 'ITEM';
  if (key === 'parentId') return !!kind && !!parents[kind];
  return key !== 'accepted' || kind === 'LEVEL';
}
function normalized(value: unknown) {
  return typeof value === 'string' ? value.trim() || null : value ?? null;
}
export function changes(draft: CriterionFields, source: CriterionFields | undefined, write: (key: Field) => boolean) {
  const patch: CriterionFields = {};
  for (const key of editable) {
    if (!write(key) || !applies(key, draft.kind) || (source && key === 'kind')) continue;
    if (key === 'extraParentIds') {
      const next = draft.extraParentIds ?? [];
      if (next.join(',') !== (source?.extraParentIds ?? []).join(',')) patch.extraParentIds = [...next];
      continue;
    }
    const value = normalized(draft[key]);
    if (value !== normalized(source?.[key])) Object.assign(patch, { [key]: value });
  }
  return patch;
}
export function issue(draft: CriterionFields, source: CriterionFields | undefined, view: (key: Field) => boolean, write: (key: Field) => boolean) {
  for (const key of mandatory(draft.kind)) {
    if (!source && !write(key)) return '缺少' + labels[key] + '新增权限';
    if (view(key) && normalized(draft[key]) == null) return '请填写' + labels[key];
  }
  if (draft.kind === 'LEVEL' && draft.name && (draft.name.length > 32 || /[,，]/.test(draft.name))) return '级别值最多 32 字，不能含逗号';
  if (applies('extraParentIds', draft.kind) && draft.extraParentIds) {
    if (draft.extraParentIds.length > 50) return '其他上级最多 50 项';
    if ((draft.parentId && draft.extraParentIds.includes(draft.parentId)) || new Set(draft.extraParentIds).size !== draft.extraParentIds.length)
      return '其他上级不能重复或包含主上级';
  }
  if (draft.kind === 'ITEM' && view('physicalType') && view('physicalMin') && view('physicalMax')) {
    const low = draft.physicalMin?.trim();
    const high = draft.physicalMax?.trim();
    if (!!draft.physicalType !== !!(low || high)) return '默认物测类别与至少一个物测界限须一并设置或清空';
    if ([low, high].some((v) => v && !/^-?\d{1,12}(\.\d{1,6})?$/.test(v))) return '物测界限最多十二位整数、六位小数';
    if (low && high && compareNumber(low, high) === 1) return '物测下限不能高于上限';
  }
  if (draft.sortOrder != null && (!Number.isInteger(draft.sortOrder) || draft.sortOrder < 0 || draft.sortOrder > 999999))
    return '请填写 0 至 999999 的整数顺序';
}
export function levelText(rows: QualityCriterionVO[]): Record<string, string> | undefined {
  if (!rows.length) return {};
  if (rows.length > 20 || rows.some((row) => !row.name || row.accepted == null || row.disabledFlag !== false || row.kind !== 'LEVEL')) return;
  const levelValues = rows.map((row) => row.name).join(',');
  const levelAccepted = rows
    .filter((row) => row.accepted)
    .map((row) => row.name)
    .join(',');
  return levelValues.length <= 300 && levelAccepted ? { levelValues, levelAccepted } : undefined;
}
export function uncertain(error: unknown) {
  const e = error as { data?: { code?: number }; response?: { status?: number } };
  return e?.data?.code === 30004 || e?.data?.code === 30038 || (e?.data?.code == null && e?.response?.status !== 403);
}
