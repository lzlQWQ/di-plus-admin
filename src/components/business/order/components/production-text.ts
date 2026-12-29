import type { Line } from '/@/api/business/order/order-api';
import { groupLines, planEdits, quantityOf, type EditContext, type MatrixEdit } from './po-grid';

// 从可复制文字的客户表格中按标题取数，不执行 PDF、脚本或公式，不猜测缺失的单号和款号。
const titles: Record<string, string> = {
  PO: 'po',
  'PO #': 'po',
  'PO NUMBER': 'po',
  'PO NO': 'po',
  'PURCHASE ORDER NUMBER': 'po',
  'PURCHASE ORDER #': 'po',
  'P.O. NO': 'po',
  'PO单号': 'po',
  订单号: 'po',
  STYLE: 'itemCode',
  'STYLE NO': 'itemCode',
  'STYLE #': 'itemCode',
  'STYLE NUMBER': 'itemCode',
  'PLM PRODUCT #': 'itemCode',
  款号: 'itemCode',
  COLOR: 'color',
  COLOUR: 'color',
  COLORWAY: 'color',
  'COLOR DESCRIPTION': 'color',
  'COLOR NAME': 'color',
  'ANF COLOR NAME': 'color',
  颜色: 'color',
  款色: 'color',
  英文色: 'colorNameEn',
  英文颜色: 'colorNameEn',
  颜色英文名: 'colorNameEn',
  'COLOR EN': 'colorNameEn',
  'COLOUR EN': 'colorNameEn',
  'COLOR NAME EN': 'colorNameEn',
  'ENGLISH COLOR': 'colorNameEn',
  'ENGLISH COLOUR': 'colorNameEn',
  SIZE: 'sizeName',
  尺码: 'sizeName',
  款码: 'sizeName',
  QTY: 'quantity',
  UNITS: 'quantity',
  QUANTITY: 'quantity',
  数量: 'quantity',
  TOTAL: 'total',
  'TOTAL UNITS': 'total',
  合计: 'total',
};
type Cell = { itemCode: string; po: string; color: string; colorNameEn?: string; sizeName: string; quantity: string };
type Notes = { productionRemark?: string; packingRemark?: string };
const title = (s: string) => titles[s.toUpperCase().replace(/\.$/, '')] || s;
const digits = (s: string) => (/^\d{1,3}(,\d{3})+$/.test(s) ? s.replaceAll(',', '') : s);

// 页首参数仅在有明确标题时作为整表默认值，禁止与明细中的款号或 PO 冲突。
function readDocument(text: string) {
  if (text.length > 120000 || /%PDF-|\0/.test(text)) throw new Error('只支持复制的表格文字，最多 12 万字符');
  const rows = text
    .replace(/\r\n?/g, '\n')
    .replaceAll('\u00a0', ' ')
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => line.includes('\t') ? line : line.trim());
  const headings = new Map<string, string>();
  const notes: Notes = {};
  for (const line of rows) {
    const heading = line.match(/^([^:：\t|^]{1,30})[:：]\s*(.*)$/);
    if (!heading) break;
    const label = heading[1].trim().toUpperCase();
    const key = title(label);
    if (!['itemCode', 'po', '生产要求', '包装要求', 'PRODUCTION INSTRUCTIONS', 'PACKING INSTRUCTIONS'].includes(key)
        && !/^说明(?:[1-9]|10)$/.test(key)) break;
    const value = heading[2].trim();
    if (headings.has(key) || !value) throw new Error('页首的 PO、款号或说明重复或为空');
    headings.set(key, value);
    if (/^说明/.test(key)) continue;
    if (key === '生产要求' || key === 'PRODUCTION INSTRUCTIONS') {
      if (notes.productionRemark) throw new Error('生产要求重复');
      notes.productionRemark = value;
    }
    if (key === '包装要求' || key === 'PACKING INSTRUCTIONS') {
      if (notes.packingRemark) throw new Error('包装要求重复');
      notes.packingRemark = value;
    }
  }
  const start = headings.size;
  for (let index = 1; index <= 10; index++) {
    const value = headings.get('说明' + index);
    if (value) notes.productionRemark = [notes.productionRemark, '说明' + index + '：' + value].filter(Boolean).join('\n');
  }
  if (Object.values(notes).some((s) => s.length > 2000)) throw new Error('生产要求与包装要求各不能超过 2000 字');
  const grandTotal = rows.at(-1)?.match(/^(?:总计|GRAND TOTAL|TOTAL UNITS)[:：]\s*([\d,]+)$/i);
  if (grandTotal) rows.pop();
  const header = rows[start];
  if (!header || rows.length < start + 2 || rows.length > start + 501) throw new Error('请粘贴含表头且不超过 500 行的订单明细');
  const split = header.includes('\t') ? /\t/ : header.includes('^') ? /\^/ : header.includes('|') ? /\|/ : header.includes('  ') ? / {2,}/ : / +/;
  const keys = header.split(split).map((s) => title(s.trim()));
  // 先限制矩阵宽度，避免过宽的无效表格触发逐码查列开销。
  if (keys.length > 506) throw new Error('尺码列超过订单的 500 条明细上限');
  if (new Set(keys).size !== keys.length || !keys.includes('color') || !['po', 'itemCode'].every((k) => keys.includes(k) || headings.has(k)))
    throw new Error('表头需含单号 PO、款号和颜色，列名不能重复');
  const long = keys.includes('sizeName') && keys.includes('quantity');
  const sizes = keys.filter((k) => !['po', 'itemCode', 'color', 'colorNameEn', 'total'].includes(k));
  if (long ? sizes.length !== 2 : !sizes.length || sizes.some((s) => !/^([2-9]?X{0,5}[SL]|M|XX?XL|均码|ONE SIZE|[0-9]{1,4}[A-Z]?)$/i.test(s)))
    throw new Error('请提供尺码与数量两列，或使用 S、M、L、数字等尺码列');
  const result: Cell[] = [];
  const seen = new Set<string>();
  for (let i = start + 1; i < rows.length; i++) {
    if (rows[i] === header) continue;
    const cells = rows[i].split(split).map((s) => s.trim());
    const get = (k: string) => cells[keys.indexOf(k)] ?? headings.get(k) ?? '';
    const po = get('po'),
      itemCode = get('itemCode'),
      colorNameEn = get('colorNameEn') || undefined,
      color = get('color');
    const error = '第 ' + (i + 1) + ' 行';
    if ((headings.has('po') && headings.get('po') !== po) || (headings.has('itemCode') && headings.get('itemCode') !== itemCode))
      throw new Error(error + '的 PO 或款号与页首不符');
    if (colorNameEn && colorNameEn.length > 180) throw new Error(error + '的英文颜色超过 180 字');
    if (cells.length !== keys.length || !po || po.length > 120 || !itemCode || !color || color.length > 180)
      throw new Error(error + '的列数、PO、款号或颜色无效');
    let total = 0;
    for (const sizeName of long ? [get('sizeName')] : sizes) {
      const value = digits(get(long ? 'quantity' : sizeName));
      if (!long && (!value || /^0+$/.test(value))) continue;
      const key = JSON.stringify([po, itemCode, color, sizeName]);
      if (!sizeName || sizeName.length > 100 || seen.has(key)) throw new Error(error + '的尺码为空、过长或重复');
      seen.add(key);
      if (!/^\d{1,12}$/.test(value) || Number(value) === 0) throw new Error(error + '的数量必须为正整数');
      const quantity = quantityOf(value);
      total += Number(quantity);
      result.push({ po, itemCode, color, ...(colorNameEn ? { colorNameEn } : {}), sizeName, quantity });
      if (result.length > 500) throw new Error('展开后超过 500 条明细');
    }
    const expected = digits(get('total'));
    if (!total || (keys.includes('total') && (!/^\d+$/.test(expected) || Number(expected) !== total)))
      throw new Error(error + '合计不符或没有正数配码');
  }
  const total = result.reduce((sum, r) => sum + Number(r.quantity), 0);
  if (!total || (grandTotal && Number(digits(grandTotal[1])) !== total)) throw new Error('整表总计不符或没有正数配码');
  return { rows: result, notes, total };
}

export function parseProductionText(text: string) {
  return readDocument(text).rows;
}

// 仅使用订单内已授权的款号。整批预演成功才生成新数组，保留未参与的配码、明细主键及动态列。
export function applyProductionText(
  text: string,
  replace: boolean,
  ctx: EditContext,
  poCodes: string[],
  header?: { draft: Notes; write: (field: keyof Notes) => boolean }
) {
  const { rows, notes, total } = readDocument(text);
  for (const field of ['productionRemark', 'packingRemark'] as const) {
    if (!notes[field]) continue;
    if (!header?.write(field)) throw new Error('生产或包装要求未授权或已审核，请去掉对应说明');
    if (header.draft[field]?.trim() && header.draft[field] !== notes[field]) throw new Error('已有生产或包装要求，不能覆盖，请先核对');
  }
  const lines = ctx.lines.slice();
  const changes: MatrixEdit[] = [];
  const groups = new Map<string, MatrixEdit['group']>();
  let updated = 0;
  for (const row of rows) {
    const styles = lines.filter((l) => l.itemCode === row.itemCode && l.itemId);
    if (!styles.length || new Set(styles.map((l) => l.itemId)).size !== 1) throw new Error('请先在订单数据中选择表格内的唯一款号 ' + row.itemCode);
    const style = styles[0],
      key = JSON.stringify([style.itemId, row.po, row.color]);
    let group = groups.get(key);
    if (!group) {
      const targets = styles.filter((l) => l.po === row.po && l.color === row.color);
      if (!targets.length) {
        if (!ctx.canAdd) throw new Error('无新增配码权限');
        const fresh: Line = { itemId: style.itemId, itemCode: style.itemCode, itemName: style.itemName, po: row.po, color: row.color };
        if (row.colorNameEn) {
          if (!ctx.write('colorNameEn', fresh)) throw new Error('缺少英文颜色新增权限');
          fresh.colorNameEn = row.colorNameEn;
        }
        if (!['po', 'color', 'itemId'].every((k) => ctx.write(k, fresh))) throw new Error('缺少新增款号、颜色或 PO 权限');
        const blank = styles.find((l) => !l.id && !l.sizeName && !l.quantity && !l.color && !l.colorCode && !l.colorNameEn && !l.po);
        const base = { ...blank, ...fresh };
        if (blank) lines.splice(lines.indexOf(blank), 1, base);
        else lines.push(base);
        targets.push(base);
      }
      const matched = groupLines(targets, true, poCodes);
      if (matched.length !== 1) throw new Error('同款、同 PO 和颜色有多个配码组，请先核对色号、交期和价格');
      group = matched[0];
      groups.set(key, group);
    }
    const original = group.cells.get(row.sizeName);
    if (row.colorNameEn && group.lines[0].colorNameEn !== row.colorNameEn)
      throw new Error('同款、同 PO、同颜色的英文颜色不一致，请先核对配码明细');
    if (original?.quantity) {
      if (!replace) throw new Error('存在已有配码，请核对并选择是否允许更新数量');
      if (original.ratio || original.ratioQty) throw new Error('原行已关联配比，请先核对并通过配比方案修改');
      updated++;
    }
    changes.push({ group, size: row.sizeName, quantity: row.quantity });
  }
  const { output } = planEdits(changes, { ...ctx, lines });
  return { output, updated, count: rows.length, total, notes };
}
