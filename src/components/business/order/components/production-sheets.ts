import type {
  MilestoneRescheduleDTO,
  Order,
  ProductionMilestoneChangeDTO,
  ProductionMilestonePreviewRowVO,
  ProductionMilestonePreviewVO,
  SheetRow,
} from '/@/api/business/order/order-api';
import type { Id } from '/@/types/id';
import { displayDecimal } from '/@/lib/decimal';
import { materialVariants, type DictRecord } from './po-grid';
import type { MaterialItemVO } from '/@/api/business/material/item/item-model';
import type { SetPart } from '/@/api/business/product/item/item-model';

export const sheets = {
  productionBom: {
    title: '订单 BOM',
    resource: 'productionOrderBom',
    guard: 'quantity',
    fields: {
      itemId: '款号',
      childItemId: '领料子款',
      materialId: '物料',
      usageName: '部位',
      mateSource: '物料来源',
      spareFlag: '是否备料',
      po: '适用 PO',
      styleColor: '款色',
      styleSize: '款码',
      specName: '物料规格',
      colorNumber: '物料颜色',
      quantity: '单耗',
      unitName: '用量单位',
      lossRate: '损耗率（%）',
      price: '单价',
      remark: '备注',
    },
  },
  measurements: {
    title: '分码尺寸',
    resource: 'productionOrderMeasurement',
    guard: 'value',
    fields: {
      itemId: '款号',
      position: '部位',
      method: '测量方法',
      sizeCode: '尺码',
      value: '尺寸',
      tolerance: '允差',
      remark: '备注',
    },
  },
  ratioPlans: {
    title: '配比方案',
    resource: 'productionOrderRatioPlan',
    guard: 'ratio',
    fields: {
      itemId: '款号',
      planName: '方案名称',
      po: 'PO',
      color: '颜色',
      sizeName: '尺码',
      ratio: '配比',
      plannedQty: '预下总数',
      packCount: '每箱包数',
      boxCount: '箱数',
      looseQty: '散件数',
      remark: '备注',
    },
  },
  milestones: {
    title: '周期节点',
    resource: 'productionOrderMilestone',
    guard: 'nodeName',
    fields: {
      nodeName: '节点名称',
      plannedDate: '计划日期',
      actualDate: '完成日期',
      workMinutes: '单件工时（分钟）',
      remark: '备注',
    },
  },
} as const;
export type Sheet = keyof typeof sheets;
export type PickSheet = Exclude<Sheet, 'milestones'>;
export type SheetCandidate = {
  key: string;
  kind: '新增' | '更新' | '相同' | '已有' | '已审核';
  before?: SheetRow;
  row: SheetRow;
};
export const sheetKeys = Object.keys(sheets) as Sheet[];
export type { SheetRow };
export type OrderSheets = Partial<Record<Sheet, SheetRow[]>>;
export type Grant = (resource: string, key: string) => boolean;
export function canViewBomChild(user: { hasPermission: (permission: string) => boolean; canViewField: Grant }) {
  return user.hasPermission('product:item:query') &&
    user.canViewField('productItem', 'parts') && user.canViewField('productItem', 'code') &&
    user.canViewField('productionOrderBom', 'itemId') && user.canViewField('productionOrderBom', 'childItemId');
}

// 子款由当前行的套装组成决定。历史归属已移出组成时仅作回显，不能重新选择。
export function bomChildren(parts: SetPart[] = []) {
  return parts.flatMap((part) => part.childItemId && part.childCode ? [{ value: part.childItemId, label: part.childCode }] : []);
}
export function frozenChildren(order: Order, itemId: string) {
  return (order.suitChoices ?? []).flatMap((part) =>
    part.setItemId === itemId && part.childItemId && part.childItemCode ? [{ value: part.childItemId, label: part.childItemCode }] : []
  );
}
export function childLabel(row: SheetRow) {
  return row.childItemId ? row.childItemCode || '历史子款' : '主件';
}

/** 已确认待随整单保存提交的按交期重排预览快照（含可撤销草稿还原信息）。 */
export interface MilestoneRescheduleSnapshot {
  dto: MilestoneRescheduleDTO;
  previousPlannedDates: Map<Id, string | null | undefined>;
  addedWorkflowRowIds: Set<Id>;
  basisKey: string;
}

/** 判定节点草稿行是否属于当前待保存的重排新增预览行（按字符串主键匹配，免疫响应式代理）。 */
export function isRescheduleAddedRow(row: SheetRow, snapshot?: MilestoneRescheduleSnapshot | null): boolean {
  return Boolean(snapshot && !row.id && row.workflowRowId && snapshot.addedWorkflowRowIds.has(row.workflowRowId));
}

/** 生成用于判定排期依据是否发生变化的稳定签名，严格区分周期天数 0 与未填。 */
export function milestoneBasisKey(
  order: Pick<Order, 'periodId' | 'orderDate' | 'plannedOfflineDate' | 'exFactoryDate' | 'deliveryDate' | 'cycleDays'>
): string {
  return JSON.stringify([
    order.periodId ?? null,
    order.orderDate ?? null,
    order.plannedOfflineDate ?? null,
    order.exFactoryDate ?? null,
    order.deliveryDate ?? null,
    order.cycleDays ?? null,
  ]);
}

/** 撤销本地草稿中尚未保存的确认重排变更，保留用户后续手改的其他日期与手工行。 */
export function revertMilestonePreview(rows: SheetRow[], snapshot?: MilestoneRescheduleSnapshot | null): SheetRow[] {
  if (!snapshot) return rows;
  const appliedById = new Map<Id, string>(snapshot.dto.updated.map((item) => [item.id, item.plannedDate]));
  return rows
    .filter((row) => !isRescheduleAddedRow(row, snapshot))
    .map((row) => {
      if (!row.id || !snapshot.previousPlannedDates.has(row.id)) return row;
      const appliedDate = appliedById.get(row.id);
      if (appliedDate !== undefined && row.plannedDate === appliedDate) {
        return { ...row, plannedDate: snapshot.previousPlannedDates.get(row.id) ?? undefined };
      }
      return row;
    });
}

/** 将后端试算预览结果应用到本地草稿并生成待随整单提交的确认重排快照（不直接写库）。 */
export function applyMilestonePreview(
  existing: SheetRow[],
  preview: ProductionMilestonePreviewVO,
  basisKey: string,
  previousSnapshot?: MilestoneRescheduleSnapshot | null
): { rows: SheetRow[]; snapshot: MilestoneRescheduleSnapshot } {
  const baseline = revertMilestonePreview(existing, previousSnapshot);
  const updatedById = new Map<Id, ProductionMilestonePreviewRowVO>(
    (preview.updated || []).filter((item): item is ProductionMilestonePreviewRowVO & { id: Id } => Boolean(item.id)).map((item) => [item.id, item])
  );
  const previousPlannedDates = new Map<Id, string | null | undefined>();
  const updatedRows = baseline.map((row) => {
    const hit = row.id ? updatedById.get(row.id) : undefined;
    if (!hit) return row;
    previousPlannedDates.set(row.id!, row.plannedDate as string | null | undefined);
    return { ...row, plannedDate: hit.plannedDate ?? row.plannedDate };
  });
  const addedWorkflowRowIds = new Set<Id>();
  const appendedRows: SheetRow[] = [];
  for (const item of preview.added || []) {
    if (item.workflowRowId) addedWorkflowRowIds.add(item.workflowRowId);
    const draftRow: SheetRow = {
      workflowRowId: item.workflowRowId ?? null,
      nodeId: item.nodeId ?? null,
      nodeName: item.nodeName ?? undefined,
      plannedDate: item.plannedDate ?? undefined,
      manualAdjustedFlag: 0,
    };
    appendedRows.push(draftRow);
  }
  const dto: MilestoneRescheduleDTO = {
    periodId: preview.periodId,
    periodVersion: preview.periodVersion,
    workflowId: preview.workflowId,
    workflowVersion: preview.workflowVersion,
    nodeVersions: { ...(preview.nodeVersions || {}) },
    added: (preview.added || [])
      .filter((item): item is ProductionMilestonePreviewRowVO & { workflowRowId: Id; nodeId: Id; plannedDate: string } =>
        Boolean(item.workflowRowId && item.nodeId && item.plannedDate)
      )
      .map((item) => ({
        workflowRowId: item.workflowRowId,
        nodeId: item.nodeId,
        plannedDate: item.plannedDate,
      })),
    updated: (preview.updated || [])
      .filter((item): item is ProductionMilestonePreviewRowVO & { id: Id; workflowRowId: Id; plannedDate: string } =>
        Boolean(item.id && item.workflowRowId && item.plannedDate)
      )
      .map((item) => ({
        id: item.id,
        workflowRowId: item.workflowRowId,
        plannedDate: item.plannedDate,
      })),
  };
  return {
    rows: [...updatedRows, ...appendedRows],
    snapshot: { dto, previousPlannedDates, addedWorkflowRowIds, basisKey },
  };
}

/** 构造周期节点人工差异载荷（与确认重排建议及明确删除分离，绝不提交 workflowRowId 与 manualAdjustedFlag）。 */
export function milestoneChangesPayload(
  rows: SheetRow[],
  old: SheetRow[],
  allow: Grant,
  options?: {
    reschedule?: MilestoneRescheduleSnapshot | null;
    patchExtensions?: (row: SheetRow, before: SheetRow | undefined, target: SheetRow) => boolean;
  }
): ProductionMilestoneChangeDTO[] {
  const previous = new Map(old.filter((r) => r.id).map((r) => [r.id!, r]));
  const reschedule = options?.reschedule;
  const appliedById = new Map<Id, string>(reschedule?.dto.updated.map((item) => [item.id, item.plannedDate]) || []);
  const resource = sheets.milestones.resource;
  const changes: SheetRow[] = [];
  for (const row of rows) {
    if (isRescheduleAddedRow(row, reschedule)) continue;
    const before = row.id ? previous.get(row.id) : undefined;
    const permResource = resource + (before ? '' : 'Create');
    const record: SheetRow = before ? { id: row.id } : {};
    if (allow(permResource, 'nodeName')) {
      const currNodeId = row.nodeId || null;
      const currName = typeof row.nodeName === 'string' ? row.nodeName.trim() || null : null;
      if (!before) {
        if (currNodeId) record.nodeId = currNodeId;
        else if (currName) record.nodeName = currName;
      } else {
        const prevNodeId = before.nodeId || null;
        const prevName = typeof before.nodeName === 'string' ? before.nodeName.trim() || null : null;
        if (currNodeId) {
          if (currNodeId !== prevNodeId) record.nodeId = currNodeId;
        } else if (prevNodeId) {
          record.nodeId = null;
          if (currName) record.nodeName = currName;
        } else if (currName !== prevName) {
          record.nodeName = currName;
        }
      }
    }
    const effectivePlannedDate =
      before && row.id && reschedule?.previousPlannedDates.has(row.id) && row.plannedDate === appliedById.get(row.id)
        ? reschedule.previousPlannedDates.get(row.id)
        : row.plannedDate;
    for (const [field, value] of [
      ['plannedDate', effectivePlannedDate],
      ['actualDate', row.actualDate],
      ['remark', row.remark],
    ] as const) {
      if (!allow(permResource, field)) continue;
      if (!before) {
        if (value != null && value !== '') record[field] = value;
      } else if ((value ?? null) !== (before[field] ?? null)) {
        Reflect.set(record, field, value ?? null);
      }
    }
    if (options?.patchExtensions) options.patchExtensions(row, before, record);
    if (!before || Object.keys(record).length > 1) changes.push(record);
  }
  return changes as ProductionMilestoneChangeDTO[];
}

/** 判断自动来源节点行是否已手调计划日期（仅用于界面草稿提示，绝不回传服务端）。 */
export function isMilestoneManuallyAdjusted(
  row: SheetRow,
  initialRow?: SheetRow,
  reschedule?: MilestoneRescheduleSnapshot | null
): boolean {
  if (isRescheduleAddedRow(row, reschedule) || !row.workflowRowId) return false;
  if (row.manualAdjustedFlag === 1) return true;
  if (!initialRow) return false;
  const applied = row.id ? reschedule?.dto.updated.find((item) => item.id === row.id)?.plannedDate : undefined;
  if (applied !== undefined && row.plannedDate === applied) return false;
  return (row.plannedDate ?? null) !== (initialRow.plannedDate ?? null);
}

export function sheetPayload(key: Sheet, rows: SheetRow[], old: SheetRow[], allow: Grant, copy = false) {
  if (key === 'milestones') {
    if (!copy) return milestoneChangesPayload(rows, old, allow) as SheetRow[];
    const permResource = sheets.milestones.resource + 'Create';
    return rows.map((row) => {
      const record: SheetRow = {};
      if (allow(permResource, 'nodeName')) {
        if (row.nodeId) record.nodeId = row.nodeId;
        else if (typeof row.nodeName === 'string' && row.nodeName.trim()) record.nodeName = row.nodeName.trim();
      }
      for (const field of ['plannedDate', 'actualDate', 'remark'] as const) {
        if (allow(permResource, field) && row[field] != null) record[field] = row[field];
      }
      return record;
    });
  }
  const previous = new Map(old.map((r) => [r.id, r]));
  const def = sheets[key];
  return rows.map((row) => {
    const before = copy ? undefined : previous.get(row.id);
    const record: SheetRow = before ? { id: row.id } : {};
    for (const field of Object.keys(def.fields)) {
      if (!allow(def.resource + (before ? '' : 'Create'), field)) continue;
      if (copy || !before) {
        if (row[field] != null) record[field] = row[field];
      } else if ((row[field] ?? null) !== (before[field] ?? null)) Reflect.set(record, field, row[field] ?? null);
    }
    return record;
  });
}
export function cloneForDisplay(key: Sheet, rows: SheetRow[], allow: Grant, view: Grant, allowNodeSource = true) {
  const payload = sheetPayload(key, rows, [], allow, true);
  if (key === 'milestones') {
    return payload.map((row, i) => {
      const source = rows[i];
      if (row.nodeId) {
        if (!allowNodeSource) {
          delete row.nodeId;
        } else if (view(sheets.milestones.resource, 'nodeName') && source.nodeName) {
          row.nodeName = source.nodeName;
        }
      }
      return row;
    });
  }
  return payload.map((row, i) => {
    if (row.childItemId && view(sheets[key].resource, 'childItemId') && rows[i].childItemCode)
      row.childItemCode = rows[i].childItemCode;
    for (const k of ['itemCode', 'materialCode', 'materialName', 'accessoryFlag', 'sourceVersion']) {
      if (view(sheets[key].resource, k) && (k === 'itemCode' ? row.itemId : row.materialId)) Reflect.set(row, k, rows[i][k]);
    }
    return row;
  });
}
export function orderStyles(order: Order, view: (key: string) => boolean = () => true) {
  if (!view('itemId')) return [];
  const code = view('itemCode'),
    name = view('itemName');
  return [
    ...new Map(
      (order.lines || [])
        .filter((l) => l.itemId && ((code && l.itemCode) || (name && l.itemName)))
        .map((l) => [l.itemId!, { value: l.itemId!, label: [code && l.itemCode, name && l.itemName].filter(Boolean).join(' · ') }])
    ).values(),
  ];
}
export function classifyChanges(original: SheetRow[], incoming: SheetRow[], sheet: Sheet) {
  const keys = Object.keys(sheets[sheet].fields);
  const sig = (r: SheetRow) => JSON.stringify(keys.map((k) => r[k] ?? null));
  const remaining = original.map(sig);
  let added = 0;
  for (const row of incoming) {
    const idx = remaining.indexOf(sig(row));
    if (idx < 0) added++;
    else remaining.splice(idx, 1);
  }
  return { added, removed: remaining.length, unchanged: incoming.length - added };
}

// 以业务标识匹配原行。来源缺少的字段可能是权限裁剪，不得借重新带入删除原有内容。
const matchFields: Record<Sheet, string[]> = {
  productionBom: ['itemId', 'materialId', 'usageName', 'styleColor', 'styleSize', 'specName', 'colorNumber', 'po'],
  measurements: ['itemId', 'position', 'sizeCode'],
  ratioPlans: ['itemId', 'planName', 'po', 'color', 'sizeName'],
  milestones: ['nodeName'],
};
const normalized = (v: unknown) => (typeof v === 'string' ? v.trim() || null : v ?? null);
export function mergeSheet(sheet: Sheet, existing: SheetRow[], incoming: SheetRow[], allow: Grant, view: Grant) {
  const { resource, fields } = sheets[sheet];
  // 指明子款的来源不能按主件匹配，也不能在新增时因字段撤权丢失子款身份。
  const identity = sheet === 'productionBom' && incoming.some(row => row.childItemId)
    ? [...matchFields[sheet], 'childItemId'] : matchFields[sheet];
  if (existing.length && identity.some((k) => !view(resource, k))) throw new Error('缺少匹配字段查看权限，无法安全更新原有行');
  const key = (r: SheetRow) => JSON.stringify(identity.map((k) => normalized(r[k])));
  const candidates = new Map<string, SheetRow[]>();
  for (const row of existing) {
    const id = key(row);
    if (!candidates.has(id)) candidates.set(id, []);
    candidates.get(id)!.push(row);
  }
  // 款号和版本提供用料，子款归属由订单维护，带入时不覆盖。多条不同归属的同料不可猜测。
  const updates = Object.keys(fields).filter((k) => !identity.includes(k) && k !== 'childItemId' && k !== 'remark' && (sheet !== 'milestones' || k === 'plannedDate'));
  const editable = (k: string, r: SheetRow) => view(resource, k) && allow(resource + (r.id ? '' : 'Create'), k);
  const compareValue = (key: string, v: SheetRow[string]) =>
    ['quantity', 'price', 'lossRate', 'ratio', 'value', 'tolerance', 'plannedQty', 'packCount'].includes(key) ? displayDecimal(v) : normalized(v);
  const different = (row: SheetRow, source: SheetRow, k: string) =>
    editable(k, row) && normalized(source[k]) !== null && compareValue(k, source[k]) !== compareValue(k, row[k]);
  const replacement = new Map<SheetRow, SheetRow>();
  const appended: SheetRow[] = [];
  const arranged: SheetRow[] = [];
  // 保留整批匹配结果。部分选择时不能用更小的来源集合重算同键行的对应关系。
  const matches: { source: SheetRow; before?: SheetRow; row: SheetRow; kind: '新增' | '更新' | '相同' }[] = [];
  let unchanged = 0,
    updated = 0;
  for (const source of incoming) {
    const list = candidates.get(key(source)) || [];
    if (sheet === 'productionBom' && list.length > 1 && new Set(list.map((row) => row.childItemId)).size > 1)
      throw new Error('同一用料有多条子款归属，请手工核对后更新');
    if (!list.length) {
      const fresh = cloneForDisplay(sheet, [source], (res, k) => allow(res, k) && view(resource, k), view)[0];
      if (identity.some((k) => normalized(source[k]) !== normalized(fresh[k]))) throw new Error('新增行缺少标识字段权限，无法安全带入');
      appended.push(fresh);
      arranged.push(fresh);
      matches.push({ source, row: fresh, kind: '新增' });
      continue;
    }
    const equal = list.findIndex((row) => !updates.some((k) => different(row, source, k)));
    if (equal < 0 && list.length > 1) throw new Error('原表有多行相同的匹配条件，请先核对重复项');
    const original = list.splice(Math.max(equal, 0), 1)[0];
    const merged = { ...original };
    if (equal < 0) {
      for (const k of updates) if (different(original, source, k)) merged[k] = source[k];
      updated++;
    } else unchanged++;
    replacement.set(original, merged);
    arranged.push(merged);
    matches.push({ source, before: original, row: merged, kind: equal < 0 ? '更新' : '相同' });
  }
  const retained = existing.filter((r) => !replacement.has(r));
  const rows = sheet === 'milestones' ? [...arranged, ...retained] : [...existing.map((row) => replacement.get(row) || row), ...appended];
  const reordered = sheet === 'milestones' && existing.some((row, i) => rows[i] !== (replacement.get(row) || row));
  return { rows, updated, unchanged, reordered, added: appended.length, retained: retained.length, matches };
}

type Stage = { dataLabel: string; sortOrder?: string | number; disabledFlag?: boolean; dictDisabledFlag?: boolean };
export function orderedStages(stages: Stage[]) {
  return stages
    .filter((s) => !!s.dataLabel?.trim() && !s.disabledFlag && !s.dictDisabledFlag)
    .sort((a, b) => Number(a.sortOrder ?? 0) - Number(b.sortOrder ?? 0));
}
export function centimeterUnit(unit?: string) {
  return ['cm', '厘米'].includes(unit?.trim().toLowerCase() || '');
}

export function materialChoices(
  data: Pick<MaterialItemVO, 'colors' | 'specs' | 'specifications'>,
  dictionary: DictRecord[],
  allowed: (k: string) => boolean
) {
  const source = (k: string) => (k === 'colors' ? allowed('colorNumber') : k === 'specifications' && allowed('specName'));
  const variants = materialVariants(data, dictionary, source, (k) => ['spec', 'color', 'colorCode'].includes(k));
  const disabled = new Set(dictionary.filter((row) => row.disabledFlag || row.dictDisabledFlag).map((row) => row.dataValue));
  const values = variants.colors
    .filter((row) => row.code && !disabled.has(row.code))
    .map(({ name, code }) => (name && name !== code ? name + ' (' + code + ')' : code!));
  return {
    specName: variants.spec.map((value) => ({ value })),
    colorNumber: [...new Set(values)].map((value) => ({ value })),
  };
}
