import { workstationSourceVisible } from '/@/components/business/design/workstation-source';
import type { Draft, Line, LineInput, Plan, PlanInput, Selection, Choice, Transition } from '/@/api/business/workstation/plan/plan-model';
import { isMode, modes, statuses, type Mode } from '/@/constants/business/workstation/plan/plan-const';
import type { Id } from '/@/types/id';

export const resource = 'workstationPlan';
export const title = '工位方案';
export const labels = {
  number: '方案单号', mode: '方案类型', status: '状态', mpsId: '生产制单', teamId: '生产班组', groupId: '设备组', remark: '备注',
  lines: '工位分配', stepId: '制单工序', employeeId: '员工', equipmentId: '机台', borrowed: '借调', stationNo: '工位编号', lineRemark: '分配说明',
  approvedTime: '审核时间', createTime: '创建时间', updateTime: '更新时间',
};
export type Field = keyof typeof labels;
export const audit = ['approvedTime', 'createTime', 'updateTime'] as const;
export const fields = ['number', 'status', 'mode', 'mpsId', 'teamId', 'groupId', 'remark', ...audit] as const;
export const searchable = ['number', 'remark'] as const;
export const pending: Record<Transition, string> = { approve: '审核', unapprove: '撤销审核', void: '作废' };
type Operation = Transition | 'copy' | 'update';
interface Rights {
  permissionsReady: boolean;
  hasPermission: (key: string) => boolean;
  canViewField: (resource: string, key: string) => boolean;
  canEditField: (resource: string, key: string) => boolean;
}

export function access(user: Rights) {
  const readable = (mode?: Mode) => workstationSourceVisible(user, mode);
  const can = (action: string) => readable() && user.hasPermission('workstation:plan:' + action);
  const view = (key: Field) => can('query') && user.canViewField(resource, key) &&
    (!['teamId', 'employeeId', 'borrowed'].includes(key) || readable('PERSON')) &&
    (!['groupId', 'equipmentId'].includes(key) || readable('MACHINE'));
  const write = (key: Field, row?: Plan) => view(key) && can(row ? 'update' : 'add') &&
    user.canEditField(resource + (row ? '' : 'Create'), key) && (key !== 'borrowed' || can('borrow')) &&
    (!row || (row.status === 'DRAFT' && view('status') && !['mode', 'mpsId', 'groupId', 'teamId'].includes(key)));
  const source = (module: string, permission: string, ...keys: string[]) =>
    user.hasPermission(permission + ':query') && keys.every((key) => user.canViewField(module, key));
  const selectable = (mode: Mode) => readable(mode) && view('lines') && view('stepId') &&
    source('mpsOrder', 'mps:order', 'steps', 'operationId') &&
    source('processOperation', 'process:operation', 'name', 'status', 'checkState') &&
    (mode === 'PERSON'
      ? view('employeeId') && view('borrowed') && source('personnelEmployee', 'personnel:employee', 'name', 'teamId')
      : view('equipmentId'));
  // 未授明细时原服务只读表头。已授明细时还须能核对该方案涉及的全部行来源。
  const detail = (row?: Plan | null) => !!row?.id && isMode(row.mode) && readable(row.mode) && (!view('lines') || selectable(row.mode));
  const add = (mode: Mode) => selectable(mode) && write('mode') && write('mpsId') && write('lines') &&
    write('stepId') && write(mode === 'PERSON' ? 'employeeId' : 'equipmentId') && write(mode === 'PERSON' ? 'teamId' : 'groupId');
  const append = (mode: Mode) => selectable(mode) && can('update') && (['lines', 'stepId', mode === 'PERSON' ? 'employeeId' : 'equipmentId'] as const)
    .every((key) => view(key) && user.canEditField(resource, key));
  const permitted = (action: Operation, row?: Plan | null) => {
    if (!row?.id || !Number.isSafeInteger(row.version) || !can(action) || !view('status') || !isMode(row.mode) || !selectable(row.mode)) return false;
    if (action === 'copy') return row.status === 'APPROVED' && (add(row.mode) || append(row.mode));
    if (action === 'unapprove') return row.status === 'APPROVED';
    return row.status === 'DRAFT';
  };
  return { can, view, write, permitted, add, append, selectable, readable, detail };
}

export function display(row: Draft, key: Field): string {
  if (key === 'status') return statuses.find((item) => item.value === row.status)?.desc ?? '—';
  if (key === 'mode') return modes.find((item) => item.value === row.mode)?.desc ?? '—';
  if (key === 'mpsId') return row.mpsIdLabel || '—';
  if (key === 'teamId') return row.teamIdLabel || '—';
  if (key === 'groupId') return row.groupIdLabel || '—';
  if (key === 'number' || key === 'remark' || key === 'approvedTime' || key === 'createTime' || key === 'updateTime') return row[key] || '—';
  return '—';
}

export const isId = (value: unknown): value is Id => typeof value === 'string' && /^[1-9]\d*$/.test(value);
const trim = (value?: string) => value?.trim() ?? '';
type Writable = (key: Field) => boolean;

// 只传确有修改的静态文本和有权修改的动态值。已存在分配行不能用新主键覆盖原来源。
export function changes(draft: Draft, row: Plan | undefined, writable: Writable, linesChanged: boolean): PlanInput {
  const result: PlanInput = { mpsVersion: draft.mpsVersion };
  if (!row) {
    if (writable('mode')) result.mode = draft.mode;
    if (writable('mpsId')) result.mpsId = draft.mpsId;
    if (draft.mode === 'PERSON' && writable('teamId')) result.teamId = draft.teamId;
    if (draft.mode === 'MACHINE' && writable('groupId')) result.groupId = draft.groupId;
  }
  if (writable('remark') && trim(draft.remark) !== trim(row?.remark)) result.remark = trim(draft.remark);
  if (writable('lines') && (!row || linesChanged)) {
    const known = new Map(row?.lines?.map((item) => [item.id, item]));
    result.lines = (draft.lines ?? []).map((item) => {
      const previous = known.get(item.id);
      const target: LineInput = item.id ? { id: item.id } : {};
      if (!item.id) {
        if (writable('stepId')) target.stepId = item.stepId;
        if (draft.mode === 'PERSON' && writable('employeeId')) target.employeeId = item.employeeId;
        if (draft.mode === 'MACHINE' && writable('equipmentId')) target.equipmentId = item.equipmentId;
        if (draft.mode === 'PERSON' && item.borrowed && writable('borrowed')) target.borrowed = true;
      }
      for (const key of ['stationNo', 'lineRemark'] as const) {
        if (writable(key) && trim(item[key]) !== trim(previous?.[key])) target[key] = trim(item[key]);
      }
      return target;
    });
    const ids = new Set(result.lines.map((line) => line.id));
    const removed = row?.lines?.map((item) => item.id).filter((id): id is Id => isId(id) && !ids.has(id));
    if (removed?.length) result.removedIds = removed;
  }
  return result;
}

export function checkLines(draft: Draft, writable: Writable) {
  if (!isMode(draft.mode) || !isId(draft.mpsId) || !Number.isSafeInteger(draft.mpsVersion)) return '请先选择制单并加载工序';
  const person = draft.mode === 'PERSON';
  if (!isId(person ? draft.teamId : draft.groupId)) return person ? '请选择生产班组' : '请选择设备组';
  if (!writable('lines')) return;
  if (!draft.lines?.length || draft.lines.length > 500) return '分配须为 1 至 500 行';
  const seen = new Set<string>();
  for (const line of draft.lines) {
    const id = person ? line.employeeId : line.equipmentId;
    if (!isId(line.stepId) || !isId(id)) return '请补全每一行的工序及分配对象';
    if (line.borrowed && !line.id && !writable('borrowed')) return '复制或添加借调行需要借调及对应字段权限';
    const key = line.stepId + '/' + id;
    if (seen.has(key)) return '同一工序不能重复分配同一员工或机台';
    seen.add(key);
  }
}

export function mayRemove(line: Line, writable: Writable, person: boolean) {
  return writable('lines') && writable('stepId') && writable(person ? 'employeeId' : 'equipmentId') &&
    (!line.id || ((!line.stationNo || writable('stationNo')) && (!line.lineRemark || writable('lineRemark')) &&
      (!line.borrowed || writable('borrowed'))));
}

export function selection(person?: Choice, machine?: Choice): Selection | undefined {
  if (!person || (machine && machine.stepId !== person.stepId)) return;
  const result: Selection = { plan: { id: person.id, version: person.version }, lineId: person.lineId };
  if (machine) {
    result.machinePlan = { id: machine.id, version: machine.version };
    result.machineLineId = machine.lineId;
  }
  return result;
}
