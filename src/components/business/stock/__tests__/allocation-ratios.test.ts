import { describe, expect, it } from 'vitest';
import {
  generateRatios, ratioDispatchReceipt, ratioDocument, ratioDraft, ratioId, ratioIdentity, ratioInteger, ratioPlan, ratioReadback, ratioVersion,
  type RatioDocument, type RatioGroup,
} from '/@/components/business/stock/components/allocation-ratios';

const key = '9007199254740993147';
const first = '9007199254740993148';
const second = '9007199254740993149';
const source = (): RatioDocument => ({
  id: key, version: 1, number: 'DEMO', status: 'DRAFT', customerId: '7', customerName: '客户', warehouseId: '9', warehouseName: '仓库',
  groups: [],
  lines: [
    { id: first, version: 3, styleId: '41', styleName: '款甲', color: '蓝', size: 'M', lotName: '一批', quantity: '7', unit: '件' },
    { id: second, version: 4, styleId: '41', styleName: '款甲', color: '蓝', size: 'M', lotName: '二批', quantity: '2', unit: '件' },
  ],
});
const main = (): RatioGroup => ({
  boxCount: 2, tail: false, lines: [
    { id: second, version: 4, unitsPerBox: 1 }, { id: first, version: 3, unitsPerBox: 3 },
  ],
});
const tail = (): RatioGroup => ({ boxCount: 1, tail: true, lines: [{ id: first, version: 3, unitsPerBox: 1 }] });

describe('配货逐行配比', () => {
  it('长主键不丢精度，不接受非法数值和伪造修订', () => {
    expect(ratioId(key)).toBe(true);
    expect(ratioId('9223372036854775807')).toBe(true);
    for (const fake of ['9223372036854775808', '0', '0001', '1.1', 11, '1e3', null]) expect(ratioId(fake)).toBe(false);
    for (const fake of [1, '-2', '0', '1.3', '2147483648', '1e2', '']) expect(ratioInteger(fake)).toBe(0);
    expect(ratioInteger('2147483647')).toBe(2147483647);
    expect(ratioVersion(0)).toBe(true);
    for (const fake of [-1, 0.5, '2', null]) expect(ratioVersion(fake)).toBe(false);
  });

  it('主键和行版本绑定，原行换序后仍以原键计算，草稿余量可见', () => {
    const original = source();
    const plan = ratioPlan(original.lines, ratioDraft([main()]), 0);
    expect(plan.remaining).toBe(1);
    expect(plan.complete).toBe(false);
    expect(plan.issue).toBe('');
    expect(plan.rows.map((row) => [row.id, row.perBox, row.assigned, row.left])).toEqual([[first, '3', 6, 1], [second, '1', 2, 0]]);
    const reversed = { ...main(), lines: [...main().lines].reverse() };
    expect(ratioIdentity([reversed])).toBe(ratioIdentity([main()]));
    const groups = generateRatios(plan, '8', true);
    expect(ratioPlan(original.lines, groups, 1).groups).toEqual([main(), tail()]);
    expect(ratioPlan(original.lines, groups, 1).complete).toBe(true);
    expect(ratioPlan(original.lines, groups, 1).boxes).toBe(3);
    expect(original.lines[0].quantity).toBe('7');
  });

  it('跨单、重复、旧版、非整件以及混用单位都不能通过预览', () => {
    const doc = source();
    expect(ratioDocument(doc, doc)).toEqual([]);
    expect(() => ratioDocument({ ...doc, id: '79' }, doc)).toThrow();
    expect(() => ratioDocument({ ...doc, version: 2 }, doc)).toThrow();
    expect(() => ratioDocument({ ...doc, status: 'APPROVED' }, doc)).toThrow();
    expect(() => ratioDocument({ ...doc, lines: [doc.lines[0], doc.lines[0]] }, doc)).toThrow();
    const group = main();
    group.lines[0].version++;
    expect(() => ratioDocument({ ...doc, groups: [group] }, doc)).toThrow();
    group.lines.push(group.lines[0]);
    expect(() => ratioDraft([group])).toThrow();
    doc.lines[0].unit = '套';
    expect(() => ratioDocument(doc, doc)).toThrow();
    doc.lines[0].unit = '件';
    doc.lines[1].quantity = '2.5';
    expect(() => ratioDocument(doc, doc)).toThrow();
  });

  it('总量相等不能覆盖单行超配，尾包在末尾且每组一箱', () => {
    const doc = source();
    const group = main();
    group.lines[0].unitsPerBox = 2;
    expect(ratioPlan(doc.lines, ratioDraft([group]), 0).issue).toContain('超过');
    expect(ratioPlan(doc.lines, ratioDraft([tail(), main()]), 0).issue).toContain('尾包');
    expect(ratioPlan(doc.lines, ratioDraft([{ ...tail(), boxCount: 2 }]), 0).issue).toContain('尾包');
    const invalid = ratioDraft([main()]);
    invalid[0].parts.set(first, '1.5');
    expect(ratioPlan(doc.lines, invalid, 0).issue).toContain('正整数');
    invalid[0].parts.clear();
    expect(ratioPlan(doc.lines, invalid, 0).issue).toContain('至少');
    invalid[0].parts.set('700', '1');
    expect(ratioPlan(doc.lines, invalid, 0).issue).toContain('无效');
  });

  it('单色满箱与余量尾包按真实款号拆分，避免同名款串组', () => {
    const doc = source();
    const full = ratioPlan(doc.lines, generateRatios(ratioPlan(doc.lines, [], 0), '3', false), 0);
    expect(full.complete).toBe(true);
    expect(full.boxes).toBe(3);
    expect(full.groups.map((group) => [group.boxCount, group.tail])).toEqual([[2, false], [1, false]]);
    doc.lines[1].styleId = '42';
    const split = ratioPlan(doc.lines, generateRatios(ratioPlan(doc.lines, [], 0), '3', false), 0);
    expect(split.groups.map((group) => [group.boxCount, group.tail])).toEqual([[2, false], [1, true]]);
    expect(split.groups[1].lines.map((cell) => [cell.id, cell.unitsPerBox])).toEqual([[first, 1], [second, 2]]);
    expect(() => generateRatios(split, '3', false)).toThrow();
    doc.lines[0].color = '';
    expect(() => generateRatios(ratioPlan(doc.lines, [], 0), '3', false)).toThrow();
  });

  it('自动分箱前先拦截越界，最多 100 箱和 1000 项', () => {
    const doc = source();
    doc.lines[0].quantity = '98';
    const hundred = generateRatios(ratioPlan(doc.lines, [], 0), '1', false);
    expect(ratioPlan(doc.lines, hundred, 0).boxes).toBe(100);
    doc.lines[0].quantity = '99';
    expect(() => generateRatios(ratioPlan(doc.lines, [], 0), '1', false)).toThrow();
    const lines = Array.from({ length: 500 }, (_, index) => ({ ...doc.lines[0], id: String(index + 1) }));
    const many = Array.from({ length: 3 }, () => ({ count: '1', tail: false, parts: new Map(lines.map((row) => [row.id, '1'])) }));
    expect(ratioPlan(lines, many, 0).issue).toContain('1000');
  });

  it('回读须匹配单头、原行、分组和新版本，转出回执逐箱且主键唯一', () => {
    const doc = source();
    const saved = { ...doc, version: 2, groups: [main(), tail()] };
    expect(ratioReadback(doc, saved, saved.groups).length).toBe(2);
    expect(() => ratioReadback(doc, saved, [main()])).toThrow();
    expect(() => ratioReadback(doc, { ...saved, warehouseId: '71' }, saved.groups)).toThrow();
    expect(() => ratioReadback(doc, { ...saved, version: 1 }, saved.groups)).toThrow();
    expect(() => ratioReadback(doc, { ...saved, lines: [...doc.lines].reverse() }, saved.groups)).toThrow();
    expect(ratioDispatchReceipt([first, second], 2)).toBe(true);
    expect(ratioDispatchReceipt([first, first], 2)).toBe(false);
    expect(ratioDispatchReceipt([first, 21], 2)).toBe(false);
    expect(ratioDispatchReceipt([first], 2)).toBe(false);
  });
});
