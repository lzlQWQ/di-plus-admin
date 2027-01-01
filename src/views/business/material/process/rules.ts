import Decimal from 'decimal.js';
import { displayDecimal } from '/@/lib/decimal';
import type { Id } from '/@/types/id';
import type {
  Group, MaterialProcess, OwnerKind, ProcessAction, ProcessDraft, ProcessOption, ProcessPatch,
  ProcessRow, ProcessSource, ProcessTransfer, ReferenceKey, RowKey, RowValue,
} from '/@/api/business/material/process/process-model';
import {
  digits, groupLabels, groups, isOwner, ownerKinds, resource, rowChoices, rowKeys, rowLabels, sourceInfo, statuses,
} from '/@/constants/business/material/process/process-const';

export const labels = {
  number: '工序档案号', ownerKind: '原档类型', ownerId: '原档', status: '工序状态', remark: '备注',
  steps: '加工工序', materials: '加工用料', crafts: '工艺明细',
  approvedBy: '审核人', approvedTime: '审核时间', createBy: '创建人', createTime: '创建时间', updateBy: '更新人', updateTime: '更新时间',
};
export type Field = keyof typeof labels;
export const audit: Field[] = ['number', 'status', 'approvedBy', 'approvedTime', 'createBy', 'createTime', 'updateBy', 'updateTime'];
export const fields: Field[] = ['number', 'ownerKind', 'ownerId', 'status', 'remark', ...audit.slice(2)];
export const searchable: Field[] = ['number', 'remark'];
const requirements: Record<Group, RowKey[]> = {
  steps: ['operationId', 'inputType'], materials: ['materialKind', 'materialId'], crafts: ['craft'],
};
const ids = new Set(['operationId', 'processingMaterialId', 'recipientId', 'materialId', 'styleId', 'supplierId']);
export const isReference = (key: RowKey): key is RowKey & ReferenceKey => ids.has(key);
export const isId = (key: unknown): key is Id => typeof key === 'string' && /^[1-9]\d*$/.test(key);
const version = (value?: number) => value != null && Number.isSafeInteger(value) && value >= 0;
export function sourceOf(key: RowKey, row: ProcessRow): ProcessSource | undefined {
  switch (key) {
    case 'operationId': return 'OUTSOURCE';
    case 'processingMaterialId': return 'FABRIC';
    case 'styleId': return 'STYLE';
    case 'supplierId': return 'SUPPLIER';
    case 'recipientId': return row.recipientKind === 'FACTORY' || row.recipientKind === 'SUPPLIER' ? row.recipientKind : undefined;
    case 'materialId': return row.materialKind === 'ACCESSORY' || row.materialKind === 'FABRIC' ? row.materialKind : undefined;
  }
}
export function referenceLabel(row: ProcessRow, key: RowKey) {
  if (!isReference(key) || !isId(row[key])) return;
  const label = Reflect.get(row, key.slice(0, -2) + 'Label');
  return typeof label === 'string' && label.trim() && label !== row[key] ? label : undefined;
}
export function setReference(row: ProcessRow, key: RowKey, id?: Id, label?: string) {
  if (!isReference(key)) return;
  row[key] = isId(id) && label?.trim() && label !== id ? id : undefined;
  Reflect.set(row, key.slice(0, -2) + 'Label', row[key] ? label : undefined);
}
export function changeKind(row: ProcessRow, key: RowKey, value: RowValue) {
  if (row[key] === value) return;
  if (key === 'materialKind') setReference(row, 'materialId');
  if (key === 'recipientKind') setReference(row, 'recipientId');
  row[key] = value;
}
export function display(row: Partial<MaterialProcess>, key: Field) {
  if (key === 'ownerId') return row.ownerLabel && row.ownerLabel !== row.ownerId ? row.ownerLabel : '—';
  if (key === 'ownerKind') return ownerKinds.find((item) => item.value === row.ownerKind)?.desc ?? '—';
  if (key === 'status') return statuses.find((item) => item.value === row.status)?.desc ?? '—';
  if (key === 'approvedBy') return row.approvedByName || '—';
  if (key === 'createBy') return row.createByName || '—';
  if (key === 'updateBy') return row.updateByName || '—';
  if (key === 'steps' || key === 'materials' || key === 'crafts') return groupLabels[key];
  return row[key] || '—';
}
export function displayRow(row: ProcessRow, key: RowKey) {
  if (isReference(key)) return referenceLabel(row, key) ?? '—';
  const value = row[key];
  if (value == null || value === '') return '—';
  if (rowChoices[key]) return rowChoices[key]?.find((option) => option.value === value)?.desc ?? '—';
  if (digits[key]) return displayDecimal(value);
  if (key === 'generateOrder') return value === true ? '是' : '否';
  return String(value);
}

interface Rights {
  permissionsReady: boolean;
  hasPermission: (key: string) => boolean;
  canViewField: (resource: string, key: string) => boolean;
  canEditField: (resource: string, key: string) => boolean;
}

export function access(user: Rights) {
  const can = (action: string) => user.permissionsReady && user.hasPermission('material:process:query') &&
    user.hasPermission('material:process:' + action);
  const view = (key: string) => can('query') && user.canViewField(resource, key);
  const source = (kind?: ProcessSource) => {
    if (!kind || !user.permissionsReady) return false;
    const { permission, module } = sourceInfo[kind];
    const partner = kind === 'SUPPLIER' || kind === 'FACTORY';
    const required = [
      kind === 'DEVELOPMENT' ? 'number' : 'code', 'name',
      kind === 'FABRIC' || kind === 'ACCESSORY' || kind === 'STYLE' ? 'disabledFlag' : 'status',
    ];
    if (kind === 'OUTSOURCE') required.push('outsourceType');
    return user.hasPermission(permission + ':query') && (!partner || user.hasPermission(permission + ':detail')) &&
      required.every((field) => user.canViewField(module, field));
  };
  const relation = (kind?: OwnerKind) => view('ownerId') && view('ownerKind') && source(kind);
  const write = (key: string, adding: boolean) => view(key) && user.canEditField(resource + (adding ? 'Create' : ''), key);
  const add = (kind: OwnerKind) => can('add') && view('status') && relation(kind) && write('ownerId', true) && write('ownerKind', true);
  const permitted = (action: ProcessAction | 'update' | 'transfer', row?: MaterialProcess | null) => {
    if (!row || !isId(row.id) || !version(row.version) || !isId(row.ownerId) || !version(row.ownerVersion) ||
        !relation(row.ownerKind) || !can(action) || !view('status')) return false;
    if (action === 'transfer') return row.ownerKind === 'DEVELOPMENT' && row.status === 'APPROVED' &&
      source('FABRIC') && user.hasPermission('material:item:update') && (add('FABRIC') || can('update'));
    return action === 'unapprove' ? row.status === 'APPROVED' : row.status === 'DRAFT';
  };
  const groupVisible = (group: Group) => view('steps') && view(group);
  const groupWrite = (group: Group) => can('update') && groupVisible(group) && write(group, false);
  const cell = (group: Group, key: RowKey, row: ProcessRow) => {
    if (!groupWrite(group) || !write(key, !row.id)) return false;
    if (key === 'recipientKind' && !write('recipientId', !row.id)) return false;
    if (key === 'materialKind' && !write('materialId', !row.id)) return false;
    if (key === 'recipientId' && !view('recipientKind')) return false;
    if (key === 'materialId' && !view('materialKind')) return false;
    return !isReference(key) || source(sourceOf(key, row));
  };
  const append = (group: Group) => groupWrite(group) && write(group, true) &&
    requirements[group].every((key) => cell(group, key, { materialKind: source('FABRIC') ? 'FABRIC' : 'ACCESSORY' }));
  const remove = (group: Group, row: ProcessRow) => groupWrite(group) && (!row.id ||
    rowKeys[group].every((key) => row[key] == null || cell(group, key, row)));
  return { can, view, source, relation, write, add, permitted, groupVisible, groupWrite, cell, append, remove };
}

export const actionKey = (row: MaterialProcess) => ({ id: row.id, version: row.version, ownerVersion: row.ownerVersion });
export function transferInput(original: MaterialProcess, fabric: ProcessOption, existing?: MaterialProcess): ProcessTransfer | undefined {
  if (original.ownerKind !== 'DEVELOPMENT' || original.status !== 'APPROVED' || !isId(original.id) ||
      !version(original.version) || !version(original.ownerVersion) || !isId(fabric.value) || !version(fabric.version) || !fabric.active) return;
  if (existing && (existing.ownerKind !== 'FABRIC' || existing.ownerId !== fabric.value || existing.ownerVersion !== fabric.version ||
    !isId(existing.id) || !version(existing.version) || existing.status !== 'DRAFT')) return;
  return { ...actionKey(original), fabricId: fabric.value, fabricVersion: fabric.version, replace: !!existing,
    ...(existing ? { targetId: existing.id, targetVersion: existing.version } : {}) };
}
export const validOption = (row: ProcessOption, id: Id) =>
  row.value === id && isId(id) && !!row.label?.trim() && row.label !== row.value && row.active && version(row.version);
export function validOwner(row: MaterialProcess, kind: OwnerKind) {
  return isOwner(row.ownerKind) && row.ownerKind === kind && isId(row.ownerId) && !!row.ownerLabel?.trim() &&
    row.ownerLabel !== row.ownerId && version(row.ownerVersion);
}

type ExtensionPatch = (group: Group, row: ProcessRow, before: ProcessRow | undefined, target: ProcessRow) => boolean;
export function changes(
  draft: ProcessDraft, original: MaterialProcess | undefined,
  remark: boolean, groupAllowed: (group: Group) => boolean,
  cell: (group: Group, key: RowKey, row: ProcessRow) => boolean, extensions: ExtensionPatch,
) {
  const values: ProcessPatch = {};
  if (remark && (draft.remark ?? '').trim() !== (original?.remark ?? '').trim()) values.remark = draft.remark?.trim() ?? '';
  if (!original) {
    values.ownerKind = draft.ownerKind;
    values.ownerId = draft.ownerId;
    values.ownerVersion = draft.ownerVersion;
    return values;
  }
  for (const group of groups) {
    if (!groupAllowed(group) || !draft[group]) continue;
    const previous = new Map((original[group] ?? []).map((row) => [row.id, row]));
    const remaining = new Set(previous.keys());
    const changed: ProcessRow[] = [], added: ProcessRow[] = [];
    for (const row of draft[group] ?? []) {
      const before = row.id ? previous.get(row.id) : undefined;
      if (row.id) remaining.delete(row.id);
      const entry: ProcessRow = row.id ? { id: row.id } : group !== 'steps' ? { stepId: row.stepId } : {};
      for (const key of rowKeys[group]) {
        if (!cell(group, key, row)) continue;
        const value = row[key] ?? null;
        const differentKind = key === 'materialId' ? before?.materialKind !== row.materialKind :
          key === 'recipientId' && before?.recipientKind !== row.recipientKind;
        if (value !== (before?.[key] ?? null) || differentKind) entry[key] = value;
      }
      // 清空加工方类型时同时清空原关联。原值不可见或不可编辑时类型控件本身禁用。
      if (before?.recipientKind && row.recipientKind == null && cell(group, 'recipientKind', row)) entry.recipientId = null;
      extensions(group, row, before, entry);
      if (!row.id) added.push(entry);
      else if (Object.keys(entry).length > 1) changed.push(entry);
    }
    const deleted = [...remaining].filter(isId);
    if (changed.length) values[group] = changed;
    const suffix = group[0].toUpperCase() + group.slice(1);
    if (added.length) Reflect.set(values, 'new' + suffix, added);
    if (deleted.length) Reflect.set(values, 'deleted' + suffix, deleted);
  }
  return values;
}

// 按工序主键分组，重复的外发工序名称不能合并比例。隐藏列留给服务端用完整原值校验。
export function rowProblem(draft: ProcessDraft, shown: (key: string) => boolean) {
  const steps = new Map((draft.steps ?? []).filter((row) => row.id).map((row) => [row.id, row]));
  const totals = new Map<Id, Decimal>(), names = new Map<Id, Set<string>>();
  for (const group of groups) {
    for (const [index, row] of (draft[group] ?? []).entries()) {
      const prefix = groupLabels[group] + '第 ' + (index + 1) + ' 行';
      if (group !== 'steps' && (!row.stepId || !steps.has(row.stepId))) return prefix + '所属工序无效，请先保存工序';
      for (const key of requirements[group]) {
        if (shown(key) && (row[key] == null || String(row[key]).trim() === '')) return prefix + '请填写' + rowLabels[key];
      }
      if (group === 'steps' && shown('recipientId') && shown('recipientKind') && !!row.recipientId !== !!row.recipientKind) {
        return prefix + '请同时选择加工方类型和档案';
      }
      for (const key of rowKeys[group]) {
        const precision = digits[key], value = row[key];
        if (!precision || !shown(key) || value == null || value === '') continue;
        const [whole, fraction] = displayDecimal(value).split('.');
        if (!/^\d+$/.test(whole) || whole.length > precision[0] || (fraction?.length ?? 0) > precision[1]) {
          return prefix + rowLabels[key] + '限非负数，整数最多 ' + precision[0] + ' 位，小数最多 ' + precision[1] + ' 位';
        }
      }
      if (!row.stepId) continue;
      const step = steps.get(row.stepId);
      if (group === 'materials' && step?.inputType === 1 && shown('ratio')) {
        if (row.ratio == null || row.ratio === '') return prefix + '请填写原料比例';
        totals.set(row.stepId, (totals.get(row.stepId) ?? new Decimal(0)).plus(String(row.ratio)));
      }
      if (group === 'materials' && step?.inputType === 2 && shown('quantity') && (row.quantity == null || row.quantity === '')) {
        return prefix + '请填写原料用量';
      }
      if (group === 'crafts' && shown('craft') && typeof row.craft === 'string') {
        const existing = names.get(row.stepId) ?? new Set<string>();
        if (existing.has(row.craft.trim())) return prefix + '工艺内容重复';
        existing.add(row.craft.trim());
        names.set(row.stepId, existing);
      }
    }
  }
  if ([...totals.values()].some((value) => !value.equals(100))) return '按比例录入时，每道工序的原料比例合计须为 100%';
}
