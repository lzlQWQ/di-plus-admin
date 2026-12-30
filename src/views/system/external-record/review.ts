import type { ExternalRecord, ExternalRecordLine, ExternalRecordUpdate } from '/@/api/system/external-record-model';
import { draftValue } from '/@/components/framework/record-panel/draft-value';
import { displayDecimal } from '/@/lib/decimal';

export const labels = { docNo: '外部单号', title: '标题', completedAt: '外部办结时间', referenceNo: '关联单号', lines: '外部明细' };
export const main = ['docNo', 'completedAt', 'title', 'referenceNo'] as const;
const lineLabels = { lineNo: '外部行号', itemCode: '项目编号 / 款号', quantity: '数量', unit: '单位', referenceLineNo: '关联行号' };
const lineKeys = Object.keys(lineLabels) as (keyof ExternalRecordLine)[];
export type Choices = Record<string, 'mine' | 'latest' | undefined>;
interface Difference {
  key: string;
  label: string;
  mine: string;
  latest: string;
  conflict: boolean;
}

function showLine(line?: ExternalRecordLine) {
  if (!line) return '无此行';
  const reference = line.referenceLineNo ? '，关联行号 ' + line.referenceLineNo : '';
  return line.itemCode + '，' + displayDecimal(line.quantity) + ' ' + line.unit + reference;
}

// 按稳定行号比对，忽略对象键顺序及可选空值。一次选择只影响该行，不覆盖别人新增或修改的其他行。
function lineValue(line?: ExternalRecordLine) {
  return line && draftValue([line.itemCode, displayDecimal(line.quantity), line.unit, line.referenceLineNo]);
}

export function reviewRecord(
  original: ExternalRecord,
  patch: ExternalRecordUpdate,
  latest: ExternalRecord,
  choices: Choices,
  unknownResult: boolean
) {
  const differences: Difference[] = [];
  const merged = { ...latest };
  const discarded = new Set<string>();
  let unmatched = false;
  function useInput(diff: Difference, label: string) {
    differences.push(diff);
    if (!diff.conflict) return true;
    if (choices[diff.key] === 'latest') discarded.add(label);
    return choices[diff.key] === 'mine';
  }
  for (const field of main) {
    const value = patch[field];
    const newest = latest[field] ?? '';
    if (value === undefined || value === newest) continue;
    const diff = { key: field, label: labels[field], mine: value || '清空', latest: newest || '空', conflict: (original[field] ?? '') !== newest };
    if (useInput(diff, labels[field])) merged[field] = value;
  }
  if (patch.lines) {
    const byNumber = (lines?: ExternalRecordLine[]) => new Map(lines?.map((line) => [line.lineNo!, line]));
    const before = byNumber(original.lines);
    const mine = byNumber(patch.lines);
    const result = byNumber(latest.lines);
    for (const number of new Set([...before.keys(), ...mine.keys()])) {
      const oldValue = lineValue(before.get(number));
      const input = mine.get(number);
      const newest = result.get(number);
      if (lineValue(input) === oldValue || lineValue(input) === lineValue(newest)) continue;
      const diff = {
        key: 'line:' + number,
        label: '外部行号 ' + number,
        mine: showLine(input),
        latest: showLine(newest),
        conflict: oldValue !== lineValue(newest),
      };
      if (!useInput(diff, labels.lines)) continue;
      if (input) result.set(number, input);
      else result.delete(number);
    }
    merged.lines = [...result.values()];
  }
  if (patch.linePatches) {
    // 原序号仅在同一版本内有效。版本已变时，必须以可见且唯一的原行号重新定位。
    const rows = (latest.lines ?? []).map((item) => ({ ...item }));
    const sameVersion = unknownResult && latest.version === original.version;
    for (const item of patch.linePatches) {
      const before = original.lines?.[item.index];
      const number = before?.lineNo;
      const matches = number ? latest.lines?.filter((line) => line.lineNo === number) : undefined;
      const index = matches?.length === 1 ? latest.lines!.indexOf(matches[0]) : !number && sameVersion ? item.index : -1;
      const newest = latest.lines?.[index];
      if (!newest) unmatched = true;
      for (const field of lineKeys) {
        if (item[field] === undefined) continue;
        const format = (value?: string) => (field === 'quantity' ? displayDecimal(value) : value ?? '');
        const value = format(item[field]);
        const current = format(newest?.[field]);
        if (newest && current === value) continue;
        const diff = {
          key: 'cell:' + item.index + ':' + field,
          label: (number ? '外部行号 ' + number : '原第 ' + (item.index + 1) + ' 行') + ' · ' + lineLabels[field],
          mine: value || '清空',
          latest: newest ? current || '空' : '无法确认对应明细',
          conflict: !!newest && current !== format(before?.[field]),
        };
        if (useInput(diff, labels.lines) && newest) rows[index][field] = item[field];
      }
    }
    merged.lines = rows;
  }
  const pending = differences.filter((entry) => entry.conflict && !choices[entry.key]).length;
  return { merged, differences, pending, discarded: [...discarded], unmatched };
}
