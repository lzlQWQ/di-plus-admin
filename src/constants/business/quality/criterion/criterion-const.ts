import type { useUserStore } from '/@/store/modules/system/user';
import type { CriterionKind, CriterionFields, QualityCriterionVO } from '/@/api/business/quality/criterion/criterion-model';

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
export const audit = ['createBy', 'createTime', 'updateBy', 'updateTime'] as const;
export const editable = ['kind', 'parentId', 'name', 'nameEn', 'sortOrder', 'accepted', 'remark'] as const;
export const fields = [...editable, 'disabledFlag', ...audit] as const;
export type Field = keyof CriterionFields;
export type Column = (typeof fields)[number];
export const labels: Record<Column, string> = {
  name: '名称',
  nameEn: '英文名称',
  kind: '类型',
  parentId: '所属上级',
  sortOrder: '顺序',
  accepted: '合格级别',
  remark: '备注',
  disabledFlag: '状态',
  createBy: '创建人',
  createTime: '创建时间',
  updateBy: '更新人',
  updateTime: '更新时间',
};
export function display(row: Partial<QualityCriterionVO>, key: Column) {
  if (key === 'kind') return (row.kind && kinds[row.kind]) || '—';
  if (key === 'parentId') return row.parentName || '—';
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
    (key !== 'parentId' || (user.canViewField(resource, 'kind') && user.canViewField(resource, 'name')));
  const write = (key: Field, adding: boolean) =>
    can(adding ? 'add' : 'update') &&
    view(key) &&
    (adding || key !== 'kind') &&
    (key !== 'parentId' || view('disabledFlag')) &&
    user.canEditField(adding ? 'qualityCriterionCreate' : resource, key);
  const statusAllowed = (row?: QualityCriterionVO) =>
    can('status') &&
    view('parentId') &&
    view('disabledFlag') &&
    user.canEditField(resource, 'disabledFlag') &&
    row?.disabledFlag != null &&
    row.version != null;
  return { can, view, write, statusAllowed };
}
export function mandatory(kind?: CriterionKind): Field[] {
  return kind && parents[kind] ? ['kind', 'name', 'parentId'] : ['kind', 'name'];
}
export function applies(key: Field, kind?: CriterionKind) {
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
