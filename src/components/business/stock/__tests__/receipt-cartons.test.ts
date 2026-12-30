import { describe, expect, it } from 'vitest';
import { cartonPreview, cartonSources, type CartonInput } from '/@/components/business/stock/components/receipt-cartons';
import { numberIssue } from '/@/components/business/stock/components/detail-lines';
import type { Line } from '/@/api/business/stock/stock-api';

const lines: Line[] = [
  { id: '101', progressId: '9007199254740993509', progressName: 'A', skuName: '受限规格', quantity: '4', batch: '原批号' },
  { id: '102', progressId: '9007199254740993510', progressName: 'B', quantity: '9007199254740993', binName: '货位甲' },
  { id: '103', progressId: '9007199254740993509', progressName: 'A', quantity: '1' },
];
const keys = new Set(['103', '102']);
const limits = new Map([['9007199254740993509', '7.0000000001']]);
const source = cartonSources(lines, keys, (row) => row.id!, () => true, limits);
const valid: CartonInput[] = [{ key: '103', boxes: '2', perBox: '2' }, { key: '102', boxes: '9007199254740993', perBox: '1' }];

describe('成品入库按箱试算', () => {
  it('实收匹数按正整数原文校验，入库件数与试算仍使用各自的精度', () => {
    for (const value of ['0', '00', '-0', '-1', '0.5', '1.25', '1.0', '1e2', '1E2', '9999999999999999999', '9223372036854775808', '10000000000000000000', '18446744073709551615']) {
      expect(numberIssue('selfin', 'rollCount', value)).toContain('正整数');
    }
    for (const value of ['1', '007', '9007199254740993', '1000000000000000000', '9223372036854775807']) {
      expect(numberIssue('selfin', 'rollCount', value)).toBeUndefined();
    }
    expect(numberIssue('selfin', 'quantity', '2.5')).toBeUndefined();
  });
  it('按原行键匹配倒序输入，对超安全整数和十位小数保持精确值', () => {
    const plan = cartonPreview(source, valid);
    expect(plan.issue).toBe('');
    expect(plan.total).toBe('9007199254740997');
    expect(plan.rows.map((r) => r.position)).toEqual([2, 3]);
    expect(plan.changes.map((r) => [r.key, r.quantity, r.excess])).toEqual([['103', '4', '0.9999999999']]);
    expect(lines.map((r) => r.quantity)).toEqual(['4', '9007199254740993', '1']);
  });
  it('隐藏无权字段和来源余量，任一勾选行缺权则整批不提供试算', () => {
    const fields = new Set(['progressId', 'quantity']);
    const rows = cartonSources(lines, new Set(['101', '102']), (row) => row.id!, (key) => fields.has(key), limits);
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => !r.product && !r.destination && !r.limit && !r.reserved)).toBe(true);
    expect(cartonSources(lines, keys, (row) => row.id!, (_, row) => row.id !== '103', limits)).toEqual([]);
  });
  it.each([null, '', '0', '0.00', '−2', '-2', '1.2', '999999999999999999999999999'])('拒绝箱数或每箱件数 %s', (value) => {
    for (const key of ['boxes', 'perBox']) {
      expect(cartonPreview(source, [{ ...valid[0], [key]: value }, valid[1]]).issue).toContain('第 3 行');
    }
  });
  it('拒绝行集不匹配、重复、每行乘积或已选合计越界', () => {
    expect(cartonPreview(source, [valid[0]]).issue).toBeTruthy();
    expect(cartonPreview(source, [valid[0], valid[0]]).issue).toBeTruthy();
    expect(cartonPreview(source, [valid[0], { ...valid[1], key: '104' }]).issue).toBeTruthy();
    const largest = '9'.repeat(26);
    expect(cartonPreview(source, [{ ...valid[0], boxes: largest }, valid[1]]).issue).toContain('第 3 行');
    expect(cartonPreview(source, [valid[0], { ...valid[1], boxes: largest }]).issue).toContain('合计');
  });
});
