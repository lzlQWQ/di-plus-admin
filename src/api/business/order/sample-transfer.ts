import type { Order, SampleOrigin, SheetRow } from './order-api';
import { compareNumber, displayDecimal } from '/@/lib/decimal';

export const sampleGroups = ['productionBom', 'measurements'] as const;
export type SampleGroup = (typeof sampleGroups)[number];
export type SampleSections = SampleGroup | 'productionBom,measurements';
export type SampleTechnical = Partial<Record<SampleGroup, SheetRow[]>>;
type Grant = {
  canViewField: (resource: string, key: string) => boolean;
  canEditField: (resource: string, key: string) => boolean;
};

const sections = {
  productionBom: {
    title: '用料带入订单 BOM', resource: 'productionOrderBom',
    source: ['materials', 'materialId', 'quantity', 'spec', 'usageName', 'lossRate', 'lineRemark'],
    fields: ['itemId', 'materialId', 'quantity', 'specName', 'usageName', 'lossRate', 'remark'],
    extra: ['mateSource', 'spareFlag', 'colorNumber', 'unitName', 'price'],
  },
  measurements: {
    title: '标准尺寸带入分码尺寸', resource: 'productionOrderMeasurement',
    source: ['measurements', 'measurePart', 'measureSize', 'standardValue', 'tolerance', 'lineRemark', 'size'],
    fields: ['itemId', 'position', 'sizeCode', 'value', 'tolerance', 'remark'],
    extra: ['method'],
  },
};

export const sampleGroupTitle = (group: SampleGroup) => sections[group].title;
export function sampleSelection(origin?: SampleOrigin): SampleGroup[] {
  if (!origin?.sampleSections) return [];
  return sampleGroups.filter(key => origin.sampleSections === 'productionBom,measurements' || origin.sampleSections === key);
}

export function sampleEditable(group: string, field: string) {
  return (group === 'productionBom' || group === 'measurements') && sections[group].extra.includes(field);
}

export function canBringSample(group: SampleGroup, user: Grant) {
  const def = sections[group];
  const writable = (resource: string, field: string) => user.canViewField(resource, field) && user.canEditField(resource + 'Create', field);
  if (!writable('productionOrder', group) || !def.source.every(key => user.canViewField('sampleOrder', key)) ||
      !def.fields.every(key => writable(def.resource, key))) return false;
  return group === 'measurements'
    ? writable('productionOrder', 'sizeUnit') && user.canViewField('productItem', 'sizes') && user.canViewField('productItemSize', 'disabledFlag')
    : ['materialCode', 'materialName'].every(key => user.canViewField(def.resource, key));
}

const text = (value: unknown) => typeof value === 'string' && !!value.trim();
export const validSampleUnit = (value: unknown) => typeof value === 'string' && !!value.trim() && value.trim().length <= 50;

/** 整组按服务端返回次序投影。缺映射时整组不带，行主键、扩展值和实测值不能跨单复制。 */
export function sampleProjection(group: SampleGroup, source: SampleTechnical | undefined, itemId: string, user: Grant) {
  if (!canBringSample(group, user)) return;
  const rows = source?.[group];
  if (!itemId || !Array.isArray(rows) || !rows.length) return;
  const output: SheetRow[] = [];
  for (const row of rows) {
    if (!row || row.itemId !== itemId) return;
    const next: SheetRow = {};
    if (group === 'productionBom') {
      if (!text(row.materialId) || !text(row.materialLabel) || !text(row.quantity)) return;
      next.materialLabel = row.materialLabel;
    } else if (!text(row.position) || !text(row.sizeCode) || !text(row.value)) return;
    for (const key of sections[group].fields) {
      if (row[key] == null) continue;
      if (typeof row[key] !== 'string') return;
      next[key] = row[key];
    }
    output.push(next);
  }
  return output;
}

/** 写入前对照已确认的来源快照，允许生产单专有填写项及经过授权的本单动态列。 */
export function sameSampleSection(group: SampleGroup, before: SheetRow[], current?: SheetRow[]) {
  return !!before.length && !!current && before.length === current.length && before.every((row, index) => {
    const next = current[index];
    return !!next && !next.id && sections[group].fields.every(key => (row[key] ?? null) === (next[key] ?? null));
  });
}

export function sampleSnapshot(origin: SampleOrigin, input: Order | undefined, itemId: string, user: Grant) {
  const selected = sampleSelection(origin);
  if (!selected.length || selected.join(',') !== origin.sampleSections) return;
  const result: SampleTechnical = {};
  for (const key of selected) {
    const rows = sampleProjection(key, input, itemId, user);
    if (!rows || (key === 'measurements' && !validSampleUnit(input?.sizeUnit))) return;
    result[key] = rows;
  }
  return result;
}

/** 只比较原样单固定列。订单保存时会匹配阶梯损耗，最终损耗率以保存回读为准。 */
export function sameSavedSection(group: SampleGroup, before: SheetRow[] | undefined, rows: SheetRow[] | undefined) {
  if (!before?.length || !rows?.length || before.length !== rows.length) return false;
  return before.every((row, index) => {
    const next = rows[index];
    return !!next?.id && sections[group].fields.every(key => {
      if (key === 'lossRate') return true;
      const left = row[key], right = next[key];
      if (left == null && right == null) return true;
      if (['quantity', 'value', 'tolerance'].includes(key)) return compareNumber(left, right) === 0;
      return (left ?? '') === (right ?? '');
    });
  });
}

export type SampleLossChange = { id: string; label: string; adjustment: string };
export function sampleLossChanges(before: SheetRow[], saved: SheetRow[]): SampleLossChange[] {
  if (!sameSavedSection('productionBom', before, saved)) return [];
  const value = (rate: unknown) => rate == null || rate === '' ? '未填' : displayDecimal(rate) + '%';
  return saved.flatMap((row, index) => {
    const original = before[index];
    if (!row.id || value(original.lossRate) === value(row.lossRate) || compareNumber(original.lossRate, row.lossRate) === 0) return [];
    return [{
      id: row.id,
      label: '第 ' + (index + 1) + ' 行 · ' + original.materialLabel,
      adjustment: '样单 ' + value(original.lossRate) + ' → 生效 ' + value(row.lossRate),
    }];
  });
}

/** 保留整组可改列。固定列不能绕过界面通过操纵草稿新增限定条件或更换物料、款码。 */
export function validSampleBody(group: SampleGroup, before: SheetRow[] | undefined, rows: SheetRow[] | undefined, user: Grant) {
  if (!before || !rows || !canBringSample(group, user) || !sameSampleSection(group, before, rows)) return false;
  const def = sections[group];
  return rows.every(row => Object.keys(row).every(key => key === 'rowExtensions' || def.fields.includes(key) ||
    (sampleEditable(group, key) && user.canViewField(def.resource, key) && user.canEditField(def.resource + 'Create', key))));
}
