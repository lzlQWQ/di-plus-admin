import Decimal from 'decimal.js';
import type { Line } from '/@/api/business/order/order-api';
import type { Item } from '/@/api/business/product/item/item-model';
import type { MaterialItemVO } from '/@/api/business/material/item/item-model';
import { displayDecimal } from '/@/lib/decimal';

type View = (field: string) => boolean;
type Write = (field: string, line: Line) => boolean;
export type VariantField = 'color' | 'colorCode' | 'sizeName' | 'spec';
export type DictRecord = { dataValue: string; dataLabel: string; disabledFlag?: boolean; dictDisabledFlag?: boolean };
type VariantRow = {
  // 只存在于选项，订单明细仍保存原有名称和色号。
  sizeId?: string;
  colorId?: string;
  name?: string;
  code?: string;
  customerColor?: string;
  customerColorCode?: string;
  colorNameEn?: string;
  price?: string;
  weight?: string;
  defaultSpec?: boolean;
};
export type ArchiveVariant = {
  color: string[];
  sizeName: string[];
  spec: string[];
  unitName: string[];
  price?: string;
  weight?: string;
  colors: VariantRow[];
  sizes: VariantRow[];
  specs: VariantRow[];
};

export function activeDict(list: DictRecord[], maxLength: number) {
  const values = new Map<string, string>();
  for (const row of list) {
    if (row.disabledFlag || row.dictDisabledFlag || !row.dataValue?.trim() || row.dataValue.length > maxLength) continue;
    values.set(row.dataValue, row.dataLabel || row.dataValue);
  }
  return values;
}
const labelOf = (row: VariantRow) => row.name || row.code || '';
const uniqueNames = (rows: VariantRow[]) => [...new Set(rows.map(labelOf).filter(Boolean))];
export function productVariants(data: Pick<Item, 'colors' | 'sizes'>, source: View, view: View) {
  const colors =
    source('colors') && (view('color') || view('colorCode'))
      ? (data.colors || [])
          .filter((row) => !row.disabledFlag && (row.name || row.code))
          .map((row) => ({
            ...(row.colorId ? { colorId: row.colorId } : {}),
            name: view('color') ? row.name : undefined,
            code: view('colorCode') ? row.code : undefined,
            ...(view('colorNameEn') && row.nameEn ? { colorNameEn: row.nameEn } : {}),
          customerColor: view('customerColor') ? row.customerColorName : undefined,
            customerColorCode: view('customerColorCode') ? row.customerColorCode : undefined,
          }))
      : [];
  const sizes =
    source('sizes') && view('sizeName')
      ? (data.sizes || []).filter((row) => !row.disabledFlag && (row.name || row.code)).map(({ code, name, sizeId }) => ({ code, name, ...(sizeId ? { sizeId } : {}) }))
      : [];
  return { colors, sizes, color: uniqueNames(colors), sizeName: uniqueNames(sizes) };
}
export function materialVariants(
  data: Pick<MaterialItemVO, 'colors' | 'specs' | 'specifications' | 'gramWeight'>,
  source: View,
  view: View
) {
  const colors =
    source('colors') && (view('color') || view('colorCode'))
      ? (data.colors || [])
          .map(({ code, name }) => ({
            code: view('colorCode') ? code || undefined : undefined,
            name: view('color') ? name || (view('colorCode') ? code : undefined) : undefined,
          }))
          .filter((row) => row.name || row.code)
      : [];
  const specs: VariantRow[] = [];
  if (source('specifications') && view('spec')) {
    for (const row of data.specs || []) {
      if (!row.name) continue;
      specs.push({
        name: row.name,
        code: row.code || undefined,
        defaultSpec: source('defaultSpec') && !!row.defaultSpec,
        price: source('specPrice') && view('price') ? row.specPrice ?? undefined : undefined,
        weight: source('specWeight') && view('weight') ? row.specWeight ?? undefined : undefined,
      });
    }
    for (const name of data.specifications || []) if (name && !specs.some((r) => r.name === name)) specs.push({ name });
  }
  return {
    colors,
    specs,
    color: uniqueNames(colors),
    spec: uniqueNames(specs),
    weight: source('gramWeight') && view('weight') ? data.gramWeight ?? undefined : undefined,
  };
}
export function variantChoices(catalog: ArchiveVariant | undefined, field: VariantField) {
  const list = (field === 'sizeName' ? catalog?.sizes : field === 'spec' ? catalog?.specs : catalog?.colors) ?? [];
  const key = field === 'colorCode' ? 'code' : 'name';
  return list.flatMap((row) => {
    const value = row[key] || (key === 'name' ? row.code : undefined);
    if (!value) return [];
    const sharedCode = field === 'colorCode' && list.some((other) => other !== row && other.code === value);
    if (sharedCode && !row.name) {
      if (list.find((other) => other.code === value) !== row) return [];
      const label = value + '（同号多色，请核对物料档案）';
      return [{ value: label, label, raw: value, row, disabled: true }];
    }
    const label = row.code && row.name && (sharedCode || row.name !== row.code) ? row.code + ' · ' + row.name : value;
    return [{ value: label, label, raw: value, row, disabled: false }];
  });
}
export function changeVariant(
  line: Line,
  field: VariantField,
  value: string | undefined,
  catalog: ArchiveVariant | undefined,
  write: Write,
  selected?: VariantRow
) {
  if (!write(field, line)) return;
  const options = variantChoices(catalog, field);
  const matches = options.filter((o) => o.raw === value);
  const found = selected || (matches.length === 1 && !matches[0].disabled ? matches[0].row : undefined);
  const prior = line[field];
  if (prior === value && !selected) return;
  if (field === 'color' || field === 'colorCode') {
    if (field === 'color' && ((prior !== value && (prior || found)) || (found && line.colorCode !== found.code))) clearColorSnapshot(line, write);
    if (field === 'colorCode' && prior !== value) {
      for (const k of ['customerColor', 'customerColorCode', 'colorNameEn', 'supplierColorCode', 'supplierColor'] as const) if (write(k, line)) line[k] = undefined;
      if (prior && options.some((o) => o.raw === prior) && write('color', line)) line.color = undefined;
    }
    if (found) {
      if (write('color', line)) line.color = found.name || found.code;
      if (write('colorCode', line)) line.colorCode = found.code;
      if (write('customerColor', line)) line.customerColor = found.customerColor;
      if (write('customerColorCode', line)) line.customerColorCode = found.customerColorCode;
      if (found.colorNameEn && write('colorNameEn', line)) line.colorNameEn = found.colorNameEn;
    }
  } else if (field === 'spec' && catalog) {
    const old = options.find((o) => o.raw === prior)?.row;
    for (const key of ['price', 'weight'] as const) {
      if (!write(key, line)) continue;
      const current = line[key];
      // 只联动档案带入的值，不覆盖已协商的单价或另行实测的克重。
      if (current == null || [old?.[key], catalog[key]].some((v) => v != null && displayDecimal(v) === displayDecimal(current))) {
        line[key] = found?.[key] ?? catalog[key];
      }
    }
  }
  line[field] = value || undefined;
}
export function defaultVariants(line: Line, catalog: ArchiveVariant, write: Write) {
  if (catalog.colors.length === 1 && !line.color && !line.colorCode) {
    const row = catalog.colors[0];
    if (write('color', line)) changeVariant(line, 'color', labelOf(row), catalog, write, row);
    else if (row.code) changeVariant(line, 'colorCode', row.code, catalog, write, row);
  }
  if (!line.spec) {
    const defaults = catalog.specs.filter((r) => r.defaultSpec);
    const spec = defaults.length === 1 ? defaults[0] : catalog.specs.length === 1 ? catalog.specs[0] : undefined;
    if (spec) changeVariant(line, 'spec', spec.name, catalog, write, spec);
  }
  for (const key of ['sizeName', 'unitName'] as const) if (!line[key] && write(key, line) && catalog[key].length === 1) line[key] = catalog[key][0];
}

export function clearColorSnapshot(line: Line, write: (key: string, line: Line) => boolean) {
  for (const key of ['colorCode', 'customerColor', 'customerColorCode', 'colorNameEn', 'supplierColorCode', 'supplierColor'] as const) {
    if (write(key, line)) line[key] = undefined;
  }
}

// 每个物理行仍以自己的 id 提交；行组只服务于编辑器，不发送给服务端。
export interface PoGroup {
  key: number;
  lines: Line[];
  cells: Map<string, Line>;
}

export interface MatrixEdit {
  group: PoGroup;
  size: string;
  quantity: string;
  ratio?: string;
  ratioQty?: number;
}

const perSize = new Set(['rowExtensions', 'id', 'sizeName', 'quantity', 'ratio', 'ratioQty', 'amount', 'requestedPo', 'requestedQuantity']);
function signature(line: Line) {
  return JSON.stringify(
    Object.entries(line)
      .filter(([k, v]) => !perSize.has(k) && v != null && v !== '')
      .sort(([a], [b]) => a.localeCompare(b))
  );
}

// 同码重复的历史行要分开。不知道实际款号或尺码时也不猜测归属。
// 未保存的新行在首次加载后通过编辑会话键保持归属，编辑 PO、颜色时不意外合并。
export function groupLines(lines: Line[], identify: boolean, poCodes: string[] = []): PoGroup[] {
  const index = new Map<string, PoGroup>();
  const groups: PoGroup[] = [];
  for (const line of lines) {
    const key = signature(line) + JSON.stringify(poCodes.map(code => Reflect.get(line,'rowExtensions')?.[code] ?? []));
    const size = line.sizeName || '';
    let group = identify && line.itemId && size ? index.get(key) : undefined;
    if (!group || group.cells.has(size)) {
      group = { key: groups.length + 1, lines: [], cells: new Map() };
      if (size) index.set(key, group);
      groups.push(group);
    }
    group.lines.push(line);
    group.cells.set(size, line);
  }
  return groups;
}

// 仅用来还原表格勾选与配码当前行。提交和回填始终使用详情原行，重复维度不猜测选中目标。
export function retainedLines(before: Line[], after: Line[]) {
  const result = new Map<Line, Line>();
  const byId = new Map(after.filter(row => row.id).map(row => [row.id, row]));
  const known = new Set(before.map(row => row.id).filter(Boolean));
  const key = (row: Line) => JSON.stringify([
    row.itemId, row.requisitionLineId, row.processingLineId, row.sourceBomId, row.po || '', row.color || '',
    row.colorCode || '', row.sizeName || '', row.spec || '', displayDecimal(row.quantity),
  ]);
  const candidates = new Map<string, Line | undefined>();
  for (const row of after) {
    if (!row.id || !row.itemId || known.has(row.id)) continue;
    const fingerprint = key(row);
    candidates.set(fingerprint, candidates.has(fingerprint) ? undefined : row);
  }
  const added = new Map<string, Line | undefined>();
  for (const row of before) {
    if (row.id) {
      const match = byId.get(row.id);
      if (match) result.set(row, match);
    } else if (row.itemId) {
      const fingerprint = key(row);
      added.set(fingerprint, added.has(fingerprint) ? undefined : row);
    }
  }
  for (const [fingerprint, row] of added) {
    const match = candidates.get(fingerprint);
    if (row && match) result.set(row, match);
  }
  return result;
}

export function quantityOf(value: string) {
  const text = value.trim();
  if (!/^\d{1,12}$/.test(text) || /^0+$/.test(text)) throw new Error('数量应为 1 至 12 位正整数');
  return text.replace(/^0+/, '');
}

// Excel 按当前选中的单元格向右、向下粘贴。任意一格无效时整块不提交。
export function pastedEdits(text: string, groups: PoGroup[], sizes: string[], start: number, column: number): MatrixEdit[] {
  const result: MatrixEdit[] = [];
  const data = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n');
  if (start < 0 || column < 0 || start + data.length > groups.length) throw new Error('粘贴超出行数，请先增加 PO');
  data.forEach((row, i) => {
    row.split('\t').forEach((v, j) => {
      if (!v.trim()) return;
      if (column + j >= sizes.length) throw new Error('粘贴超出尺码列，请先补充尺码');
      const group = groups[start + i],
        size = sizes[column + j];
      if (/^0+$/.test(v.trim()) && !group.cells.get(size)?.quantity) return;
      try {
        result.push({ group, size, quantity: quantityOf(v) });
      } catch {
        throw new Error('第 ' + (start + i + 1) + ' 行 ' + (size || '数量') + ' 需要正整数，清除已有数量请使用移除尺码');
      }
    });
  });
  if (!result.length) throw new Error('没有可带入的数量');
  return result;
}

// 比例 × 套数必须精确到整件，禁止舍入后改变订单数量。
export function ratioEdits(group: PoGroup, ratios: Map<string, string>, sets: number): MatrixEdit[] {
  if (!Number.isInteger(sets) || sets < 1 || sets > 2147483647) throw new Error('请填写有效的正整数套数');
  const result: MatrixEdit[] = [];
  for (const [size, v] of ratios) {
    if (!v || /^0+(\.0+)?$/.test(v)) continue;
    if (!/^\d{1,12}(\.\d{1,8})?$/.test(v)) throw new Error('请检查 ' + size + ' 的配比，最多 8 位小数');
    const quantity = new Decimal(v).times(sets);
    if (!quantity.isInteger()) throw new Error(size + ' 的计算数量不是整件，请调整配比或套数');
    result.push({ group, size, quantity: quantityOf(quantity.toFixed()), ratio: v, ratioQty: sets });
  }
  if (!result.length) throw new Error('请至少填写一个正数配比');
  return result;
}

export interface EditContext {
  lines: Line[];
  canAdd: boolean;
  write: (key: string, line: Line) => boolean;
  duplicate: (line: Line) => Line;
}

export function fillQuantities(groups: PoGroup[], sizes: string[], row: number, column: number, direction: 'down' | 'right'): MatrixEdit[] {
  const group = groups[row];
  const size = sizes[column];
  if (!group || size == null) throw new Error('请选中数量格');
  const raw = group.cells.get(size)?.quantity;
  if (!raw) throw new Error('请先填写当前数量');
  const quantity = quantityOf(new Decimal(raw).toFixed());
  const edits =
    direction === 'down'
      ? groups.slice(row + 1).map((g) => ({ group: g, size, quantity }))
      : sizes
          .slice(column + 1)
          .filter(Boolean)
          .map((s) => ({ group, size: s, quantity }));
  if (!edits.length) throw new Error(direction === 'down' ? '已是末行' : '已是最后一个尺码');
  return edits;
}

export function moveRows(groups: PoGroup[], row: number, step: -1 | 1) {
  const out = groups.slice();
  if (!out[row] || !out[row + step]) throw new Error('不能继续移动');
  out.splice(row + step, 0, ...out.splice(row, 1));
  return out.flatMap((group) => group.lines);
}

// 先在独立副本上计划所有列的更改。保留原行主键和未授权数据，只有新尺码走新增权限。
export function planEdits(edits: MatrixEdit[], context: EditContext) {
  const { lines, write, duplicate, canAdd } = context;
  const replacements = new Map<Line, Line>();
  const additions = new Map<Line, Line[]>();
  const owners = new Map<Line, number>();
  for (const edit of edits) {
    const { group, size, quantity, ratio, ratioQty } = edit;
    const base = group.lines[0];
    // 唯一一行、尚未填数量和尺码的新空行可被首个尺码占用。已有历史行绝不挪用。
    const empty =
      !base.id &&
      !base.sizeName &&
      !base.quantity &&
      group.lines.length === 1 &&
      !replacements.has(base) &&
      !edits.some((e) => e.group === group && !e.size);
    const old = group.cells.get(size) || (empty ? base : undefined);
    if (!size && !old) throw new Error('未分码列只能修改原有数量');
    if (old && replacements.has(old)) throw new Error('同一个尺码不能重复分配');
    if (!old && !canAdd) throw new Error('缺少新增明细权限');
    const line = old ? { ...old } : duplicate(base);
    if (!old) {
      delete line.id;
      delete line.amount;
      delete line.ratio;
      delete line.ratioQty;
      for (const key of Object.keys(base)) {
        if (perSize.has(key) || key === 'itemName' || key === 'itemCode') continue;
        const value = Reflect.get(base, key);
        if (value != null && value !== '' && value !== Reflect.get(line, key)) throw new Error('无权为新尺码复制完整行属性，请单独新增明细');
      }
    }
    if (!write('quantity', line)) throw new Error('没有数量修改权限');
    if ((old?.sizeName || '') !== size) {
      if (!write('sizeName', line)) throw new Error('没有尺码修改权限');
      line.sizeName = size;
    }
    if (ratio !== undefined) {
      if (!write('ratio', line) || !write('ratioQty', line)) throw new Error('没有配比或配比数量权限');
      line.ratio = ratio;
      line.ratioQty = ratioQty;
    }
    line.quantity = quantityOf(quantity);
    owners.set(line, group.key);
    if (old) replacements.set(old, line);
    else {
      const tail = group.lines[group.lines.length - 1];
      if (!additions.has(tail)) additions.set(tail, []);
      additions.get(tail)!.push(line);
    }
  }
  const output = lines.flatMap((line) => [replacements.get(line) ?? line, ...(additions.get(line) ?? [])]);
  if (output.length > 500) throw new Error('每单最多 500 条尺码明细');
  return { output, owners };
}
