import { describe, it, expect } from 'vitest';
import type { Line } from '/@/api/business/order/order-api';
import {
  clearColorSnapshot,
  groupLines,
  retainedLines,
  quantityOf,
  pastedEdits,
  ratioEdits,
  planEdits,
  moveRows,
  fillQuantities,
  type EditContext,
} from '../po-grid';

it('回读后仅按真实主键或唯一新增维度恢复勾选，顺序和重复行不用于判断', () => {
  const added = { itemId: '1', quantity: '2', colorCode: '003' };
  const old = { ...added, id: '100' };
  const saved = { ...added, id: '102', quantity: '2.000' };
  const changed = { ...old, quantity: '4' };
  const matches = retainedLines([old, added], [saved, changed]);
  expect(matches.get(old)).toBe(changed);
  expect(matches.get(added)).toBe(saved);
  expect(retainedLines([added, { ...added }], [saved]).size).toBe(0);
  expect(retainedLines([added], [saved, { ...saved, id: '103' }]).size).toBe(0);
  expect(added).not.toHaveProperty('id');
});

function context(lines: Line[]): EditContext {
  return { lines, canAdd: true, write: () => true, duplicate: (l) => ({ ...l }) };
}
const row = (id: string, sizeName = 'S', extra: Partial<Line> = {}): Line => ({
  id,
  itemId: '2180009999999999901',
  po: 'PO-202612',
  sizeName,
  price: '0.00000011',
  quantity: '12',
  color: '蓝',
  ...extra,
});
describe('生产订单横向配码', () => {
  it('换色清除档案色号和客户、供应商颜色，保留价格和无权覆盖的字段', () => {
    const line = row('1', 'S', { colorCode: 'C', customerColor: '客户蓝', colorNameEn: 'Navy', customerColorCode: 'B', supplierColorCode: 'S' });
    clearColorSnapshot(line, (k) => k !== 'supplierColorCode');
    expect([line.colorCode, line.customerColor, line.customerColorCode]).toEqual([undefined, undefined, undefined]);
    expect(line.colorNameEn).toBeUndefined();
    expect([line.price, line.supplierColorCode]).toEqual(['0.00000011', 'S']);
  });
  it('待审申请不拆散当前相同 PO 的不同尺码，生效后按新 PO 分行', () => {
    const rows = [row('1'), row('2', 'M', { requestedQuantity: '20', requestedPo: '海外' })];
    expect(groupLines(rows, true)).toHaveLength(1);
    rows[1].po = '海外';
    expect(groupLines(rows, true)).toHaveLength(2);
  });
  it('仅合并可识别且非尺码属性完全相同的行', () => {
    const rows = [row('1'), row('2', 'M', { quantity: '10', ratio: '1.5', amount: '18' }), row('3', 'M')];
    const groups = groupLines(rows, true);
    expect(groups.map((g) => g.lines.map((l) => l.id))).toEqual([['1', '2'], ['3']]);
    expect(groupLines(rows, false)).toHaveLength(3);
    expect(groupLines([row('1', ''), row('2', 'M')], true)).toHaveLength(2);
  });
  it.each([
    { itemId: '2' },
    { po: 'PO-2' },
    { color: '粉' },
    { dueDate: '2026-12-28' },
    { price: '0.00000012' },
    { originalDueDate: '2027-01-01' },
    { arrivalPort: '上海' },
    { channel: '线上' },
    { processingPrice: '6' },
    { note: '备注' },
    { customerColorCode: '蓝-1' },
    { colorNameEn: 'Navy Blue' },
  ])('属性差异 %s 不合并', (diff) => {
    expect(groupLines([row('1'), row('2', 'M', diff)], true)).toHaveLength(2);
  });
  it('跨行粘贴不改变行主键、原始属性和非目标记录', () => {
    const lines = [row('1'), row('2', 'M'), row('3', 'S', { po: 'PO2' })];
    const groups = groupLines(lines, true);
    const edits = pastedEdits('23\t24\t25\r\n3\t\t4\r\n', groups, ['S', 'M', 'L'], 0, 0);
    const { output } = planEdits(edits, context(lines));
    expect(output.map((l) => l.id)).toEqual(['1', '2', undefined, '3', undefined]);
    expect(output.map((l) => l.quantity)).toEqual(['23', '24', '25', '3', '4']);
    expect(output[4].po).toBe('PO2');
    expect(output[2].price).toBe('0.00000011');
    expect(lines.map((l) => l.quantity)).toEqual(['12', '12', '12']);
  });
  it('遇到越界、非法数量时拒绝整块', () => {
    const groups = groupLines([row('1')], true);
    for (const v of ['0', '-1', '2.5', '1e3', '', '1234567890123', '2\t3', '2\n3']) expect(() => pastedEdits(v, groups, ['S'], 0, 0)).toThrow();
    expect(quantityOf('00011')).toBe('11');
  });
  it('新增占用第一条空尺码占位，保留已有未分码行主键', () => {
    const lines: Line[] = [{ itemId: 'A' }, row('42', '')];
    const groups = groupLines(lines, true);
    const { output } = planEdits(pastedEdits('3\t2\n4\t5', groups, ['S', 'M'], 0, 0), context(lines));
    expect(output.map((l) => l.sizeName)).toEqual(['S', 'M', '', 'S', 'M']);
    expect(output[2]).toEqual(lines[1]);
  });
  it('旧行改数量不依赖新增权，新列及改动按各自权限整批校验', () => {
    const lines = [row('1')];
    const group = groupLines(lines, true)[0];
    const edits = pastedEdits('8\t9', [group], ['S', 'M'], 0, 0);
    expect(planEdits([edits[0]], { ...context(lines), canAdd: false }).output[0].quantity).toBe('8');
    expect(() => planEdits(edits, { ...context(lines), canAdd: false })).toThrow();
    expect(() => planEdits(edits, { ...context(lines), write: (k) => k !== 'sizeName' })).toThrow();
    expect(() => planEdits(edits, { ...context(lines), write: (k, l) => k !== 'quantity' || !!l.id })).toThrow();
    expect(() => planEdits(edits, { ...context(lines), duplicate: () => ({}) })).toThrow();
    expect(lines[0].quantity).toBe('12');
  });
  it('按比例乘套数要求整件且不受二进制浮点误差影响', () => {
    const rows = [row('1')];
    const group = groupLines(rows, true)[0];
    const edits = ratioEdits(
      group,
      new Map([
        ['S', '0.1'],
        ['M', '1.2'],
        ['L', '0'],
      ]),
      10
    );
    expect(edits.map((e) => e.quantity)).toEqual(['1', '12']);
    const ctx = context(rows);
    expect(() => planEdits(edits, { ...ctx, write: (k) => k !== 'ratioQty' })).toThrow();
    const { output } = planEdits(edits, ctx);
    expect(output[0]).toMatchObject({ id: '1', quantity: '1', ratio: '0.1', ratioQty: 10 });
    expect(output[1]).toMatchObject({ sizeName: 'M', quantity: '12', ratio: '1.2', ratioQty: 10 });
    expect(() => ratioEdits(group, new Map([['S', '0.11']]), 10)).toThrow();
    expect(() => ratioEdits(group, new Map([['S', '1']]), 0)).toThrow();
  });
  it('超出五百行时回滚整批', () => {
    const lines = Array.from({ length: 500 }, (_, i) => row(String(i)));
    const edits = pastedEdits('10', groupLines(lines, true), ['M'], 0, 0);
    expect(() => planEdits(edits, context(lines))).toThrow();
    expect(lines).toHaveLength(500);
  });
  it('批量粘贴不会将未分码占位覆盖成同一条记录', () => {
    const lines: Line[] = [{ itemId: 'A' }];
    const { output } = planEdits(pastedEdits('10\t20', groupLines(lines, true), ['S', ''], 0, 0), context(lines));
    expect(output.map((l) => [l.sizeName, l.quantity])).toEqual([
      [undefined, '20'],
      ['S', '10'],
    ]);
  });
  it('移动时整组保留尺码及物理主键', () => {
    const lines = [row('1'), row('2', 'M'), row('3', 'L', { po: 'PO2' })];
    const groups = groupLines(lines, true);
    const moved = moveRows(groups, 0, 1);
    expect(moved.map((l) => l.id)).toEqual(['3', '1', '2']);
    expect(moveRows(groupLines(moved, true), 1, -1)).toEqual(lines);
    expect(() => moveRows(groups, 0, -1)).toThrow();
  });
  it('F4 同列向下、F6 同行向右，均受目标字段权限制', () => {
    const lines = [row('1', 'S', { quantity: '7.00000000' }), row('2', 'M'), row('3', 'S', { po: 'PO2' })];
    const groups = groupLines(lines, true);
    const sizes = ['S', 'M', 'L', ''];
    const down = fillQuantities(groups, sizes, 0, 0, 'down');
    const right = fillQuantities(groups, sizes, 0, 0, 'right');
    expect(planEdits(down, context(lines)).output.map((l) => l.quantity)).toEqual(['7.00000000', '12', '7']);
    expect(right.map((e) => e.size)).toEqual(['M', 'L']);
    expect(planEdits(right, context(lines)).output.map((l) => l.quantity)).toEqual(['7.00000000', '7', '7', '12']);
    expect(() => planEdits(right, { ...context(lines), write: (k, l) => k !== 'quantity' || l.id !== '2' })).toThrow();
    expect(() => fillQuantities(groups, sizes, 1, 0, 'down')).toThrow();
    expect(() => fillQuantities(groups, sizes, 0, 2, 'right')).toThrow();
  });
});

it('纵向动态列逐码独立，只有配码列参与横向分组', () => {
  const lines = ['S', 'M', 'L'].map((size,index) => ({
    ...row(String(index+1),size),
    rowExtensions: {ext_pack:[index===2 ? '散装' : '整箱'],ext_spare:[String(index)]},
  }));
  const groups = groupLines(lines,true,['ext_pack']);
  expect(groups.map(g=>g.lines.length)).toEqual([2,1]);
  expect(groups[0].cells.get('M')).toBe(lines[1]);
  expect(groupLines(lines,true)).toHaveLength(1);
});
