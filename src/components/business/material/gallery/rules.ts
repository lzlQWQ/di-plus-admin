import type { CategoryOption, Gallery, GalleryDraft, GalleryInput, GalleryKey } from '/@/api/business/material/gallery/gallery-model';

const titles = {
  name: '材质名称',
  code: '分类编码',
  parentId: '上级分类',
  categoryId: '所属分类',
  sortOrder: '排序',
  status: '状态',
  picture: '附件',
  remark: '备注',
  uploader: '上传人',
  uploadedAt: '上传时间',
  createBy: '创建人',
  createTime: '创建时间',
  updateBy: '更新人',
  updateTime: '更新时间',
  approvedBy: '审核人',
  approvedTime: '审核时间',
};
export type Field = keyof typeof titles;
export const lengths = { code: 50, name: 120, remark: 500 };
export type TextField = keyof typeof lengths;
export type GalleryAction = 'update' | 'delete' | 'approve' | 'unapprove';
export const actions = { delete: '删除', approve: '审核', unapprove: '撤销审核' };

interface Rights {
  permissionsReady: boolean;
  hasPermission: (key: string) => boolean;
  canViewField: (resource: string, key: string) => boolean;
  canEditField: (resource: string, key: string) => boolean;
}

export function valid(row?: Partial<GalleryKey> | null): row is GalleryKey {
  return typeof row?.id === 'string' && /^[1-9]\d*$/.test(row.id) && Number.isSafeInteger(row.version) && Number(row.version) >= 0;
}

export function access(category: boolean, user: Rights) {
  const resource = category ? 'materialGalleryCategory' : 'materialGallery';
  const permission = category ? 'material:galleryCategory:' : 'material:gallery:';
  const title = category ? '材质分类' : '材质图册';
  const labels = { ...titles, name: category ? '分类名称' : '材质名称' };
  const link = category ? 'parentId' : 'categoryId';
  const required: Field[] = category ? ['name'] : ['name', 'categoryId'];
  const searchable: TextField[] = category ? ['code', 'name', 'remark'] : ['name', 'remark'];
  const audit: Field[] = ['uploader', 'uploadedAt', 'createBy', 'createTime', 'updateBy', 'updateTime'];
  if (!category) audit.push('approvedBy', 'approvedTime');
  const formFields: Field[] = category ? ['code', 'name', 'parentId', 'sortOrder', 'picture', 'remark'] : ['name', 'categoryId', 'picture', 'remark'];
  const fields: Field[] = category ? [...formFields, ...audit] : ['status', ...formFields, ...audit];
  const can = (action: string) => user.permissionsReady && user.hasPermission(permission + 'query') && user.hasPermission(permission + action);
  const view = (key: Field) => can('query') && user.canViewField(resource, key);
  const relation = () => view(link) && user.hasPermission('material:galleryCategory:query') &&
    ['code', 'name'].every((field) => user.canViewField('materialGalleryCategory', field));
  const permitted = (action: GalleryAction, row?: Gallery | null) => {
    if (!row || !valid(row) || !can(action)) return false;
    if (category) return ['update', 'delete'].includes(action) && (!row.parentId || relation());
    if (!row.categoryId || !relation() || !view('status')) return false;
    if ((action === 'approve' || action === 'unapprove') && !view('name')) return false;
    return action === 'unapprove' ? row.status === 'APPROVED' : row.status === 'DRAFT';
  };
  const write = (key: Field, row?: Gallery) => formFields.includes(key) && view(key) &&
    (row ? permitted('update', row) : can('add')) && user.canEditField(resource + (row ? '' : 'Create'), key) &&
    (key !== link || (relation() && (!row || can('move')))) &&
    (key !== 'picture' || user.hasPermission('support:file:upload'));
  const add = (parent?: CategoryOption) => required.every((key) => write(key)) && (!parent || write(link));
  return { resource, permission, title, labels, link, required, searchable, audit, formFields, fields, can, view, relation, write, permitted, add } as const;
}

export function display(row: Partial<Gallery>, key: Field): string {
  if (key === 'parentId') return row.parentLabel || '—';
  if (key === 'categoryId') return row.categoryLabel || '—';
  if (key === 'picture') return isWorkbook(row) ? '预览 Excel' : row.picture ? '查看图片' : '—';
  if (key === 'status') return row.status === 'APPROVED' ? '已审核' : row.status === 'DRAFT' ? '草稿' : '—';
  if (key === 'createBy') return row.createByName || '—';
  if (key === 'updateBy') return row.updateByName || '—';
  if (key === 'approvedBy') return row.approvedByName || '—';
  return String(row[key] ?? '—');
}

// 只按真实键和版本承接来源，不用同名项补齐缺失选项。
export function option(id: string, row: Gallery, version?: number): CategoryOption | undefined {
  if (!valid(row) || id !== row.id || !row.code?.trim() || !row.name?.trim() ||
      (version !== undefined && row.version !== version)) return;
  return { id: row.id, version: row.version, label: row.code + ' · ' + row.name };
}

export function changes(category: boolean, draft: GalleryDraft, original: Gallery | undefined, writable: (key: Field) => boolean,
                        target?: CategoryOption) {
  const values: GalleryInput = {};
  for (const key of Object.keys(lengths) as TextField[]) {
    if (!writable(key) || (key === 'code' && !category)) continue;
    const value = draft[key]?.trim() ?? '';
    if (value !== (original?.[key]?.trim() ?? '')) values[key] = value;
  }
  if (category && writable('sortOrder') && draft.sortOrder !== original?.sortOrder) values.sortOrder = draft.sortOrder ?? 0;
  if (category && writable('parentId') && (draft.parentId ?? null) !== (original?.parentId ?? null)) {
    if (!draft.parentId && original?.parentId) values.parentId = null;
    else if (target && target.id === draft.parentId) {
      values.parentId = target.id;
      values.parentVersion = target.version;
    }
  } else if (!category && writable('categoryId') && target && target.id === draft.categoryId && target.id !== original?.categoryId) {
    values.categoryId = target.id;
    values.categoryVersion = target.version;
  }
  if (writable('picture')) {
    if (typeof draft.picture === 'string') values.picture = draft.picture;
    else if (draft.picture === null && original?.picture) values.picture = null;
  }
  return values;
}

// 只根据授权元数据分流。不能通过手填扩展名、名称或历史地址发起文件请求。
export function isWorkbook(row?: Partial<Gallery> | null): boolean {
  return row?.picture === true && (row.pictureType === 'xls' || row.pictureType === 'xlsx') && valid(row);
}
export function stageWorkbook(name?: string) {
  return !!name && /[.]xlsx?$/i.test(name);
}
export const attachmentTypes = '.jpg,.jpeg,.png,.xls,.xlsx';
