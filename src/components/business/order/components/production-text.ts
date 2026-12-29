import type { Line } from '/@/api/business/order/order-api';
import { groupLines, planEdits, quantityOf, type EditContext, type MatrixEdit } from './po-grid';

// 从可复制文字的客户表格中按标题取数，不执行 PDF、脚本或公式，不猜测缺失的单号和款号。
const titles: Record<string, string> = {
  PO: 'po',
  'PO #': 'po',
  'PO NUMBER': 'po',
  'PO NO': 'po',
  订单号: 'po',
  STYLE: 'itemCode',
  'STYLE NO': 'itemCode',
  'STYLE #': 'itemCode',
  'PLM PRODUCT #': 'itemCode',
  款号: 'itemCode',
  COLOR: 'color',
  COLOUR: 'color',
  颜色: 'color',
  款色: 'color',
  SIZE: 'sizeName',
  尺码: 'sizeName',
  款码: 'sizeName',
  QTY: 'quantity',
  UNITS: 'quantity',
  QUANTITY: 'quantity',
  数量: 'quantity',
  TOTAL: 'total',
  合计: 'total',
};
type Cell = { itemCode: string; po: string; color: string; sizeName: string; quantity: string };
export function parseProductionText(text: string) {
  if (text.length > 120000 || /%PDF-|\0/.test(text)) throw new Error('只支持复制的表格文字，最多 12 万字符');
  const rows = text
    .replace(/\r\n?/g, '\n')
    .trim()
    .split('\n')
    .filter((line) => line.trim());
  if (rows.length < 2 || rows.length > 501) throw new Error('请粘贴含表头且不超过 500 行的订单明细');
  const split = rows[0].includes('\t') ? /\t/ : rows[0].includes('^') ? /\^/ : rows[0].includes('|') ? /\|/ : / {2,}/;
  const fields = rows[0].split(split).map((s) => s.trim());
  const keys = fields.map((s) => titles[s.toUpperCase().replace(/\.$/, '')] || s);
  if (new Set(keys).size !== fields.length || !['po', 'itemCode', 'color'].every((k) => keys.includes(k)))
    throw new Error('表头需含单号 PO、款号和颜色，列名不能重复');
  const long = keys.includes('sizeName') && keys.includes('quantity');
  const sizes = keys.filter((k) => !['po', 'itemCode', 'color', 'total'].includes(k));
  if (long ? sizes.length !== 2 : !sizes.length || sizes.some((s) => !/^([2-9]?X{0,5}[SL]|M|XX?XL|均码|ONE SIZE|[0-9]{1,4}[A-Z]?)$/i.test(s)))
    throw new Error('请提供尺码与数量两列，或使用 S、M、L、数字等尺码列');
  const result: Cell[] = [];
  const seen = new Set<string>();
  for (let i = 1; i < rows.length; i++) {
    const cells = rows[i].split(split).map((s) => s.trim());
    const get = (k: string) => cells[keys.indexOf(k)] || '';
    const po = get('po'),
      itemCode = get('itemCode'),
      color = get('color');
    const error = '第 ' + (i + 1) + ' 行';
    if (cells.length !== keys.length || !po || po.length > 120 || !itemCode || !color || color.length > 160)
      throw new Error(error + '的列数、PO、款号或颜色无效');
    let total = 0;
    for (const sizeName of long ? [get('sizeName')] : sizes) {
      const value = get(long ? 'quantity' : sizeName);
      if (!long && (!value || /^0+$/.test(value))) continue;
      const key = JSON.stringify([po, itemCode, color, sizeName]);
      if (!sizeName || sizeName.length > 100 || seen.has(key)) throw new Error(error + '的尺码为空、过长或重复');
      seen.add(key);
      if (!/^\d{1,12}$/.test(value) || Number(value) === 0) throw new Error(error + '的数量必须为正整数');
      const quantity = quantityOf(value);
      total += Number(quantity);
      result.push({ po, itemCode, color, sizeName, quantity });
      if (result.length > 500) throw new Error('展开后超过 500 条明细');
    }
    if (!total || (keys.includes('total') && (!/^\d+$/.test(get('total')) || Number(get('total')) !== total)))
      throw new Error(error + '合计不符或没有正数配码');
  }
  return result;
}

// 仅使用订单内已授权的款号。整批预演成功才生成新数组，保留未参与的配码、明细主键及动态列。
export function applyProductionText(text: string, replace: boolean, ctx: EditContext, poCodes: string[]) {
  const rows = parseProductionText(text);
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
        if (!['po', 'color', 'itemId'].every((k) => ctx.write(k, fresh))) throw new Error('缺少新增款号、颜色或 PO 权限');
        const blank = styles.find((l) => !l.id && !l.sizeName && !l.quantity && !l.color && !l.colorCode && !l.po);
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
    if (original?.quantity) {
      if (!replace) throw new Error('存在已有配码，请核对并选择是否允许更新数量');
      if (original.ratio || original.ratioQty) throw new Error('原行已关联配比，请先核对并通过配比方案修改');
      updated++;
    }
    changes.push({ group, size: row.sizeName, quantity: row.quantity });
  }
  const { output } = planEdits(changes, { ...ctx, lines });
  return { output, updated, count: rows.length, total: rows.reduce((sum, r) => sum + Number(r.quantity), 0) };
}
