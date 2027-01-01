import type { Technique, TechniqueInput, TechniqueParent } from '/@/api/business/material/technique/technique-model';
import { isKind, techniqueTypes } from '/@/constants/business/material/technique/technique-const';

export const resource = 'materialTechnique';
export const title = '面料工艺目录';
export const labels = {
  kind: '工艺类别',
  parentId: '上级目录',
  code: '编码',
  name: '名称',
  nameEn: '英文名',
  commonName: '通用名',
  remark: '备注',
  createBy: '创建人',
  createTime: '创建时间',
  updateBy: '更新人',
  updateTime: '更新时间',
};
export type Field = keyof typeof labels;
export const lengths = { code: 50, name: 120, nameEn: 160, commonName: 160, remark: 500 };
export type TextField = keyof typeof lengths;
export const searchable = Object.keys(lengths) as TextField[];
export const audit: Field[] = ['createBy', 'createTime', 'updateBy', 'updateTime'];
export const fields: Field[] = ['kind', 'parentId', ...searchable, ...audit];
export const required: Field[] = ['kind', 'code', 'name'];

interface Rights {
  permissionsReady: boolean;
  hasPermission: (key: string) => boolean;
  canViewField: (resource: string, key: string) => boolean;
  canEditField: (resource: string, key: string) => boolean;
}

export function access(user: Rights) {
  const can = (action: string) => user.permissionsReady && user.hasPermission('material:technique:query') &&
    user.hasPermission('material:technique:' + action);
  const view = (key: Field) => can('query') && user.canViewField(resource, key);
  const relation = () => view('parentId') && view('kind') && view('name');
  const write = (key: Field, row?: Technique) =>
    (searchable.includes(key as TextField) || (!row && (key === 'parentId' || key === 'kind'))) &&
    view(key) && can(row ? 'update' : 'add') && user.canEditField(resource + (row ? '' : 'Create'), key);
  const add = (parent?: TechniqueParent) => required.every((key) => write(key)) && (!parent || (relation() && write('parentId')));
  const permitted = (action: 'update' | 'delete', row?: Technique | null) => !!row?.id && Number.isSafeInteger(row.version) &&
    can(action) && (!row.parentId || relation());
  return { can, view, write, relation, add, permitted };
}

export function display(row: Partial<Technique>, key: Field) {
  if (key === 'parentId') return row.parentName ?? '—';
  if (key === 'kind') return techniqueTypes.find((item) => item.value === row.kind)?.desc ?? '—';
  if (key === 'createBy') return row.createByName || '—';
  if (key === 'updateBy') return row.updateByName || '—';
  return row[key] || '—';
}

// 路径跳转只保留经回读确认的主键、类型、上级名称和版本，不携带草稿或关联档案的动态内容。
export function parentOf(selected: Technique, loaded: Technique): TechniqueParent | undefined {
  if (!isKind(loaded.kind) || !loaded.name || selected.id !== loaded.id || loaded.version !== selected.version ||
      loaded.parentId || selected.parentId || typeof loaded.id !== 'string' || !/^[1-9]\d*$/.test(loaded.id)) return;
  return { id: loaded.id, kind: loaded.kind, version: loaded.version, name: loaded.name };
}

export function changes(draft: TechniqueInput, original: Technique | undefined, writable: (key: Field) => boolean, parent?: TechniqueParent) {
  const values: TechniqueInput = {};
  if (!original && writable('kind')) {
    values.kind = parent?.kind ?? draft.kind;
    if (parent && writable('parentId')) {
      values.parentId = parent.id;
      values.parentVersion = parent.version;
    }
  }
  for (const key of searchable) {
    if (!writable(key)) continue;
    const value = draft[key]?.trim() ?? '';
    if (value !== (original?.[key]?.trim() ?? '')) values[key] = value;
  }
  return values;
}
