import type { Order } from '/@/api/business/order/order-api';
import dayjs from 'dayjs';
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
export const sheetKeys = Object.keys(sheets) as Sheet[];
import type { SheetRow } from '/@/api/business/order/order-api';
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
export function sheetPayload(key: Sheet, rows: SheetRow[], old: SheetRow[], allow: Grant, copy = false) {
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
export function cloneForDisplay(key: Sheet, rows: SheetRow[], allow: Grant, view: Grant) {
  const payload = sheetPayload(key, rows, [], allow, true);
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
  }
  const retained = existing.filter((r) => !replacement.has(r));
  const rows = sheet === 'milestones' ? [...arranged, ...retained] : [...existing.map((row) => replacement.get(row) || row), ...appended];
  const reordered = sheet === 'milestones' && existing.some((row, i) => rows[i] !== (replacement.get(row) || row));
  return { rows, updated, unchanged, reordered, added: appended.length, retained: retained.length };
}

type Stage = { dataLabel: string; sortOrder?: string | number; disabledFlag?: boolean; dictDisabledFlag?: boolean };
export function orderedStages(stages: Stage[]) {
  return stages
    .filter((s) => !!s.dataLabel?.trim() && !s.disabledFlag && !s.dictDisabledFlag)
    .sort((a, b) => Number(a.sortOrder ?? 0) - Number(b.sortOrder ?? 0));
}
export function stagePlan(stages: Stage[], order: Order): SheetRow[] {
  const names = [...new Set(orderedStages(stages).map((stage) => stage.dataLabel.trim()))];
  if (!names.length) throw new Error('请先在周期节点字典启用节点');
  if (!order.deliveryDate || (!order.orderDate && !order.cycleDays)) throw new Error('请先填写开单日期和交货日期');
  const delivery = dayjs(order.deliveryDate);
  const factory = dayjs(order.exFactoryDate || order.deliveryDate);
  const end = dayjs(order.plannedOfflineDate || order.deliveryDate);
  const start = order.cycleDays ? end.subtract(order.cycleDays, 'day') : dayjs(order.orderDate);
  if (
    ![start, end, delivery, factory].every((d) => d.isValid()) ||
    end.isBefore(start) ||
    factory.isAfter(delivery) ||
    end.isAfter(delivery) ||
    factory.isBefore(start) ||
    (order.plannedOfflineDate && end.isAfter(factory))
  )
    throw new Error('请核对开单、最晚下线、出厂与交货日期的先后顺序');
  const ordinary = names.filter((n) => n !== '交货' && n !== '出厂').length;
  // 有交货日而未指定下线日时，普通节点仍不得晚于提前安排的出厂日。
  const limit = end.isBefore(factory) ? end : factory;
  let i = 0;
  return names.map((nodeName) => {
    const date =
      nodeName === '交货' ? delivery : nodeName === '出厂' ? factory : start.add(Math.round((limit.diff(start, 'day') * ++i) / ordinary), 'day');
    return { nodeName, plannedDate: date.format('YYYY-MM-DD') };
  });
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
