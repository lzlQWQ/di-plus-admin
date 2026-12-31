import Decimal from 'decimal.js';
import type { InspectionDraft, InspectionKind } from '/@/api/business/supply/quality-model';
import type { DetailRow } from '/@/components/business/design/row-columns';

export const inspectionGroups = ['rolls', 'flaws', 'tests'] as const;
export type InspectionGroup = typeof inspectionGroups[number];
export const isInspectionGroup = (key: string): key is InspectionGroup => inspectionGroups.some((group) => group === key);
export type InspectionLine = Record<string, string> & DetailRow;
export const unitFields = ['supplierUnit', 'rollRate', 'rateMode', 'inputUnit', 'supplierMeasured'];
export const levelFields = ['levelValues', 'levelAccepted', 'levelActual'];
export const criterionKeys = ['criterionId', 'criterionVersion'];

/** 选用行锁定参数提供的名称、值域和合格级别。数值项目由检验员另填上下限。 */
export function fixedCriterionCell(row: InspectionLine, key: string) {
  if (!row.criterionId) return false;
  return ['testName', 'levelValues', 'levelAccepted'].includes(key)
    || (row.levelValues ? ['testMin', 'testMax', 'testValue'].includes(key) : key === 'levelActual');
}

function validCriterion(row: InspectionLine) {
  if (row.criterionId === undefined && row.criterionVersion === undefined) return true;
  return /^[1-9]\d*$/.test(row.criterionId) && /^(0|[1-9]\d*)$/.test(row.criterionVersion);
}
const observationFields = ['inspectionLevel', 'colorLight', 'edgeDifference', 'endDifference', 'skew', 'handFeel'];
export const lotFields = ['dyeLot', 'shade', 'deltaE', ...unitFields, ...observationFields];

export const requiredLineKeys = {
  rolls: ['rollNo', 'rollQuantity', 'rollRejected'],
  flaws: ['flawName', 'flawQuantity'],
  tests: ['testName'],
};

export function lineKeys(kind: InspectionKind, group: InspectionGroup) {
  if (group === 'rolls') return kind === 'FabricQuality' ? ['rollNo', 'dyeLot', 'shade', 'deltaE', 'rollQuantity', 'rollRejected', ...unitFields, ...observationFields] : [];
  if (group === 'tests') return ['testName', 'testUnit', 'testMin', 'testMax', 'testValue', ...levelFields, 'testResult'];
  return [...(kind === 'FabricQuality' ? ['flawRollNo'] : []), 'flawName', 'flawPosition', 'flawPoints', 'flawQuantity', 'flawImages'];
}

export function inspectionLines(json: unknown): InspectionLine[] | undefined {
  if (!json) return [];
  if (typeof json !== 'string') return;
  try {
    const rows: unknown = JSON.parse(json);
    if (
      Array.isArray(rows) &&
      rows.every((row) => row && typeof row === 'object' && !Array.isArray(row) && Object.entries(row).every(([key, value]) =>
        key === 'rowExtensions'
          ? !!value && typeof value === 'object' && !Array.isArray(value) &&
            Object.values(value).every(items => Array.isArray(items) && items.every(item => typeof item === 'string'))
          : typeof value === 'string'))
    )
      return rows;
  } catch {
    // 历史明细无法解析时只读，避免错误替换成空数组。
  }
}

export function replaceable(
  kind: InspectionKind,
  group: InspectionGroup,
  original: unknown,
  view: (key: string) => boolean,
  write: (key: string) => boolean
) {
  const keys = lineKeys(kind, group).filter((key) => key !== 'testResult');
  const rows = inspectionLines(original);
  if (!keys.length || !rows || !requiredLineKeys[group].every(write)) return false;
  if (group === 'tests' && !(write('testValue') && (write('testMin') || write('testMax'))) && !levelFields.every(write)) return false;
  if (!rows.length) return true;
  const keysPresent = rows.filter(row => row.id !== undefined);
  // 旧卷匹与疵点可能没有行键，允许正常补录。已分配的行键不能为空、重复或被转换为浮点数。
  if (group === 'tests' && (keysPresent.length !== rows.length || rows.some(row => !validCriterion(row)))) return false;
  if (keysPresent.some(row => !row.id || !/^[1-9]\d*$/.test(row.id)) || new Set(keysPresent.map(row => row.id)).size !== keysPresent.length) return false;
  // 新增的可选列无默认授权，已有卷匹没有实测值时仍可编辑；后端按原有非空列复核替换权限。
  const optional = [...unitFields, ...observationFields, ...levelFields];
  return keys.every(key => optional.includes(key) || view(key)) && rows.every((row) => Object.entries(row).every(([key, value]) =>
    key === 'id' || key === 'rowExtensions' || (group === 'tests' && (key === 'testResult' || criterionKeys.includes(key)))
    || (keys.includes(key) && (!value || write(key)))));
}

const Amount = Decimal.clone({ precision: 64 });
const quantity = (text?: string) => (text && /^\d{1,14}(\.\d{1,10})?$/.test(text) ? new Amount(text) : undefined);
const measurement = (text?: string) => (text && /^-?\d{1,14}(\.\d{1,10})?$/.test(text) ? new Amount(text) : undefined);

export function exceedsTolerance(deltaE?: string, tolerance?: string) {
  const limit = quantity(tolerance);
  return !!limit && !!quantity(deltaE)?.gt(limit);
}

/** 只生成空白卷匹的初始实检数，最后一卷吸收十位小数尾差。不按比例分摊实测不良。 */
export function generateRolls(draft: InspectionDraft, prefix: string, count: string, sourceRoll?: string) {
  const total = quantity(draft.inspectionType === 'SAMPLE' ? draft.sampleQuantity ?? '' : draft.quantity ?? '');
  if (draft.inspectionType === 'EXEMPT' || !total?.gt(0)) return { error: '请先填写本次实检量' };
  if (!/^[1-9]\d{0,2}$/.test(count) || Number(count) > 200) return { error: '请输入 1 至 200 的整数卷数' };
  if (sourceRoll && count !== '1') return { error: '指定了送货卷号时只可生成一卷' };
  if (!sourceRoll && (!prefix.trim() || prefix.trim().length > 61)) return { error: '卷号前缀应为 1 至 61 字' };
  const each = total.div(count).toDecimalPlaces(10, Decimal.ROUND_DOWN);
  if (each.isZero()) return { error: '实检量太小，请减少卷数' };
  return { rows: Array.from({ length: Number(count) }, (_, index) => ({
    rollNo: sourceRoll || prefix.trim() + String(index + 1).padStart(3, '0'),
    rollQuantity: (index + 1 === Number(count) ? total.minus(each.times(index)) : each).toFixed(),
    rollRejected: '0',
  })) };
}

/** 旧衣智按供应商到物料的方向保存换算率，反向录入时使用逆运算。 */
export function convertedRoll(row: InspectionLine) {
  const supplier = row.inputUnit === 'SUPPLIER';
  const input = quantity(supplier ? row.supplierMeasured : row.rollQuantity);
  const rate = quantity(row.rollRate);
  if ((!supplier && row.inputUnit !== 'MATERIAL') || !['0', '1'].includes(row.rateMode) || !input?.gt(0) || !rate?.gt(0)) return;
  const value = (supplier === (row.rateMode === '0') ? input.times(rate) : input.div(rate)).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  if (!value.gt(0) || !quantity(value.toFixed())) return;
  return { key: supplier ? 'rollQuantity' : 'supplierMeasured', value: value.toFixed() };
}

export function levelChoices(raw?: string) {
  if (!raw || raw.length > 300) return [];
  const values = raw.split(/[,，]/).map(value => value.trim());
  return values.length > 20 || new Set(values).size !== values.length || values.some(value => !value || value.length > 32) ? [] : values;
}

function levelVerdict(row: InspectionLine) {
  if (row.testMin || row.testMax || row.testValue) return;
  const domain = levelChoices(row.levelValues);
  const accepted = levelChoices(row.levelAccepted);
  if (!domain.includes(row.levelActual) || !accepted.length || !accepted.every(value => domain.includes(value))) return;
  return accepted.includes(row.levelActual) ? '合格' : '不合格';
}

export function testVerdict(row: InspectionLine) {
  return row.testResult || measuredVerdict(row);
}

/** 仅用有效的实测值重算，供整批结果与已保存的单项结论核对。 */
export function measuredVerdict(row: InspectionLine) {
  if (levelFields.some(key => row[key])) return levelVerdict(row);
  const actual = measurement(row.testValue);
  const min = measurement(row.testMin);
  const max = measurement(row.testMax);
  if (!actual || (!min && !max) || (row.testMin && !min) || (row.testMax && !max) || (min && max && min.gt(max))) return;
  return (min && actual.lt(min)) || (max && actual.gt(max)) ? '不合格' : '合格';
}

export function linesIssue(kind: InspectionKind, draft: InspectionDraft, write: (key: string) => boolean) {
  const rolls = kind === 'FabricQuality' ? inspectionLines(draft.rolls) : [];
  const flaws = inspectionLines(draft.flaws);
  const tests = inspectionLines(draft.tests);
  const names = new Set(rolls?.map((row) => row.rollNo?.trim()).filter(Boolean));
  if (write('rolls') && rolls?.length) {
    const key = 'rolls';
    if (draft.inspectionType === 'EXEMPT') return { key, message: '免检不登记卷匹，请先清空逐卷记录' };
    if (rolls.length > 200) return { key, message: '逐卷检验最多 200 行' };
    let checked = new Amount(0);
    let failed = new Amount(0);
    for (const [index, row] of rolls.entries()) {
      const prefix = '第 ' + (index + 1) + ' 卷';
      if (!row.rollNo?.trim() || row.rollNo.length > 64) return { key, message: prefix + '请填写卷号，最多 64 字' };
      if (row.dyeLot?.length > 64 || row.shade?.length > 64) return { key, message: prefix + '缸号和色组各限 64 字' };
      if ((row.deltaE || row.shade?.trim()) && !row.dyeLot?.trim()) return { key, message: prefix + '填写色差或色组时请填写缸号' };
      if (row.deltaE && !quantity(row.deltaE)) return { key, message: prefix + '色差值须为非负数' };
      const total = quantity(row.rollQuantity);
      const rejected = quantity(row.rollRejected);
      if (!total?.gt(0)) return { key, message: prefix + '实检量须为正数' };
      if (!rejected || rejected.gt(total)) return { key, message: prefix + '不合格数须在零和实检量之间' };
      if (observationFields.some(field => row[field]?.length > 64)) return { key, message: prefix + '等级与外观实测各限 64 字' };
      if (unitFields.some(field => row[field])) {
        const expected = convertedRoll(row);
        if (!row.supplierUnit?.trim() || row.supplierUnit.length > 20 || !expected || !quantity(row[expected.key])?.eq(expected.value))
          return { key, message: prefix + '请核对供应商单位、录入单位、方向、换算率及两种实检量' };
      }
      checked = checked.plus(total);
      failed = failed.plus(rejected);
    }
    if (names.size !== rolls.length) return { key, message: '卷号重复，请核对逐卷记录' };
    const expected = quantity(draft.inspectionType === 'SAMPLE' ? draft.sampleQuantity ?? '' : draft.quantity ?? '');
    if (expected && !checked.eq(expected)) return { key, message: '各卷实检量之和须等于本次实检量 ' + expected.toFixed() };
    const rejected = quantity(draft.rejected ?? '');
    if (rejected && !failed.eq(rejected)) return { key, message: '各卷不合格数之和须等于本次不合格数 ' + rejected.toFixed() };
  }
  if (write('tests') && tests?.length) {
    const key = 'tests';
    if (draft.inspectionType === 'EXEMPT') return { key, message: '免检不登记理化项目，请先清空理化明细' };
    if (tests.length > 200) return { key, message: '理化检验最多 200 行' };
    const projects = new Set<string>();
    for (const [index, row] of tests.entries()) {
      const prefix = '理化第 ' + (index + 1) + ' 行';
      if (!validCriterion(row)) return { key, message: prefix + '检验项目版本缺失，请重新选用' };
      if (!row.testName?.trim() || row.testName.length > 64) return { key, message: prefix + '请填写项目，最多 64 字' };
      if (projects.has(row.testName.trim())) return { key, message: prefix + '项目重复，请核对名称' };
      projects.add(row.testName.trim());
      if (row.testUnit?.length > 20) return { key, message: prefix + '单位最多 20 字' };
      if (levelFields.some(field => row[field])) {
        if (!levelVerdict(row)) return { key, message: prefix + '级别项目仅填写值域、合格级别及实测级别，级别须取自值域' };
        continue;
      }
      if (!measurement(row.testValue)) return { key, message: prefix + '请填写有效的实测值' };
      if (!row.testMin && !row.testMax) return { key, message: prefix + '请至少填写一个限值' };
      const min = measurement(row.testMin);
      const max = measurement(row.testMax);
      if ((row.testMin && !min) || (row.testMax && !max)) return { key, message: prefix + '请填写有效的限值' };
      if (min && max && min.gt(max)) return { key, message: prefix + '下限不能大于上限' };
    }
  }
  if (write('flaws') && flaws?.length) {
    const key = 'flaws';
    if (draft.inspectionType === 'EXEMPT') return { key, message: '免检不登记疵点，请先清空疵点记录' };
    if (flaws.length > 200) return { key, message: '疵点明细最多 200 行' };
    const images = new Set(draft.defectImages?.split(','));
    for (const [index, row] of flaws.entries()) {
      const prefix = '疵点第 ' + (index + 1) + ' 行';
      if (write('rolls') && (names.size || row.flawRollNo) && !names.has(row.flawRollNo)) return { key, message: prefix + '请重新选择所属卷号' };
      if (!row.flawName?.trim() || row.flawName.length > 64) return { key, message: prefix + '请填写名称，最多 64 字' };
      if (row.flawPosition?.length > 100) return { key, message: prefix + '位置最多 100 字' };
      if (row.flawPoints && !/^[0-4]$/.test(row.flawPoints)) return { key, message: prefix + '扣分须为 0 至 4 的整数' };
      if (!quantity(row.flawQuantity)?.gt(0)) return { key, message: prefix + '疵点数须为正数' };
      if (row.flawImages && row.flawImages.split(',').some((id) => !images.has(id)))
        return { key, message: prefix + '关联图片已移除，请重新选择或取消关联' };
    }
  }
}
