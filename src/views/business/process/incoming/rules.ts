import type { ProcessIncoming, ProcessIncomingInput } from '/@/api/business/process/incoming/incoming-model';

export const resource = 'processIncoming';
export const title = '来料加工工序';
export const labels = {
  code: '编码',
  name: '名称',
  enabled: '启用状态',
  remark: '备注',
  createBy: '创建人',
  createTime: '创建时间',
  updateBy: '更新人',
  updateTime: '更新时间',
};
export type Field = keyof typeof labels;
export const lengths = { code: 50, name: 120, remark: 500 };
export type TextField = keyof typeof lengths;
export const searchable = Object.keys(lengths) as TextField[];
export const audit: Field[] = ['enabled', 'createBy', 'createTime', 'updateBy', 'updateTime'];
export const fields: Field[] = [...searchable, ...audit];
export const required: Field[] = ['code', 'name'];

interface Rights {
  permissionsReady: boolean;
  hasPermission: (key: string) => boolean;
  canViewField: (resource: string, key: string) => boolean;
  canEditField: (resource: string, key: string) => boolean;
}

export function access(user: Rights) {
  const can = (action: string) => user.permissionsReady && user.hasPermission('process:incoming:query') &&
    user.hasPermission('process:incoming:' + action);
  const view = (key: Field) => can('query') && user.canViewField(resource, key);
  const write = (key: Field, row?: ProcessIncoming) =>
    searchable.includes(key as TextField) && view(key) && can(row ? 'update' : 'add') &&
    user.canEditField(resource + (row ? '' : 'Create'), key);
  const add = () => required.every((key) => write(key));
  const permitted = (action: 'update' | 'delete' | 'availability', row?: ProcessIncoming | null) =>
    !!row?.id && Number.isSafeInteger(row.version) && row.version >= 0 && can(action) &&
    (action !== 'availability' || (view('enabled') && typeof row.enabled === 'boolean'));
  return { can, view, write, add, permitted };
}

export function display(row: Partial<ProcessIncoming>, key: Field) {
  if (key === 'enabled') return row.enabled == null ? '—' : row.enabled ? '启用' : '停用';
  if (key === 'createBy') return row.createByName || '—';
  if (key === 'updateBy') return row.updateByName || '—';
  return row[key] || '—';
}

export function changes(draft: ProcessIncomingInput, original: ProcessIncoming | undefined, writable: (key: Field) => boolean) {
  const values: ProcessIncomingInput = {};
  for (const key of searchable) {
    if (!writable(key)) continue;
    const value = draft[key]?.trim() ?? '';
    if (value !== (original?.[key]?.trim() ?? '')) values[key] = value;
  }
  return values;
}
