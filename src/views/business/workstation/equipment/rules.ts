import type { Equipment, EquipmentInput, EquipmentParent } from '/@/api/business/workstation/equipment/equipment-model';
import { isStatus, equipmentTypes } from '/@/constants/business/workstation/equipment/equipment-const';

export const resource = 'workstationEquipment';
export const title = '设备组与机台';
export const labels = {
  status: '启用状态',
  parentId: '所属设备组',
  code: '编码',
  name: '名称',
  specification: '规格型号',
  stationNo: '工位编号',
  remark: '备注',
  createBy: '创建人',
  createTime: '创建时间',
  updateBy: '更新人',
  updateTime: '更新时间',
};
export type Field = keyof typeof labels;
export const lengths = { code: 50, name: 120, specification: 160, stationNo: 160, remark: 500 };
export type TextField = keyof typeof lengths;
export const searchable = Object.keys(lengths) as TextField[];
export const audit: Field[] = ['createBy', 'createTime', 'updateBy', 'updateTime'];
export const fields: Field[] = ['status', 'parentId', ...searchable, ...audit];
export const required: Field[] = ['status', 'name'];

interface Rights {
  permissionsReady: boolean;
  hasPermission: (key: string) => boolean;
  canViewField: (resource: string, key: string) => boolean;
  canEditField: (resource: string, key: string) => boolean;
}

export function access(user: Rights) {
  const can = (action: string) => user.permissionsReady && user.hasPermission('workstation:equipment:query') &&
    user.hasPermission('workstation:equipment:' + action);
  const view = (key: Field) => can('query') && user.canViewField(resource, key);
  const relation = () => view('parentId') && view('status') && view('name');
  const write = (key: Field, row?: Equipment) =>
    (searchable.includes(key as TextField) || (!row && key === 'parentId') || (key === 'status' && (!row || can('status')))) &&
    view(key) && can(row ? 'update' : 'add') && user.canEditField(resource + (row ? '' : 'Create'), key);
  const add = (parent?: EquipmentParent) => required.every((key) => write(key)) && (!parent || (parent.status === 'ENABLED' && relation() && write('parentId')));
  const permitted = (action: 'update' | 'delete', row?: Equipment | null) => !!row?.id && Number.isSafeInteger(row.version) &&
    can(action) && (!row.parentId || relation());
  return { can, view, write, relation, add, permitted };
}

export function display(row: Partial<Equipment>, key: Field) {
  if (key === 'parentId') return row.parentName ?? '—';
  if (key === 'status') return equipmentTypes.find((item) => item.value === row.status)?.desc ?? '—';
  if (key === 'createBy') return row.createByName || '—';
  if (key === 'updateBy') return row.updateByName || '—';
  return row[key] || '—';
}

// 路径跳转只保留经回读确认的主键、类型、上级名称和版本，不携带草稿或关联档案的动态内容。
export function parentOf(selected: Equipment, loaded: Equipment): EquipmentParent | undefined {
  if (!isStatus(loaded.status) || !loaded.name || selected.id !== loaded.id || loaded.version !== selected.version ||
      loaded.parentId || selected.parentId || typeof loaded.id !== 'string' || !/^[1-9]\d*$/.test(loaded.id)) return;
  return { id: loaded.id, status: loaded.status, version: loaded.version, name: loaded.name };
}

export function changes(draft: EquipmentInput, original: Equipment | undefined, writable: (key: Field) => boolean, parent?: EquipmentParent) {
  const values: EquipmentInput = {};
  if (!original && writable('status')) {
    values.status = draft.status;
    if (parent && writable('parentId')) {
      values.parentId = parent.id;
      values.parentVersion = parent.version;
    }
  }
  if (original && writable('status') && draft.status !== original.status) values.status = draft.status;
  for (const key of searchable) {
    if (!writable(key)) continue;
    const value = draft[key]?.trim() ?? '';
    if (value !== (original?.[key]?.trim() ?? '')) values[key] = value;
  }
  return values;
}
