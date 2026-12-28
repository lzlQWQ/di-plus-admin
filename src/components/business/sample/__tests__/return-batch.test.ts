import { describe, expect, it } from 'vitest';
import { returnBatch, visibleLoanLines } from '../return-batch';

describe('归还来源复核', () => {
  const line = { id: '1', color: '蓝', size: 'S', quantity: '2' };

  it('整单归还和分次归还共用已授权的借单详情', () => {
    expect(visibleLoanLines({ sourceId: '9', lines: [line] })).toBe(true);
    expect(visibleLoanLines({ lines: [line] })).toBe(false);
    expect(visibleLoanLines({ sourceId: '9', lines: [] })).toBe(false);
  });

  it.each(['color', 'size', 'quantity'])('任一行被裁去 %s 时禁用归还', (key) => {
    expect(visibleLoanLines({ sourceId: '9', lines: [line, { ...line, id: '2', [key]: undefined }] })).toBe(false);
  });
});

describe('样衣分次归还', () => {
  const id = '990000000000000001';
  const rows = [
    { id, remainingQuantity: '9007199254740993' },
    { id: '2', remainingQuantity: '3' },
    { id: '3', remainingQuantity: '0' },
  ];

  it('忽略空行，按原行主键发送并精确汇总', () => {
    expect(returnBatch(rows, { [id]: '9007199254740993', '2': ' 1 ', '3': '' })).toEqual({
      lines: [
        { lineId: id, quantity: '9007199254740993' },
        { lineId: '2', quantity: '1' },
      ],
      total: '9007199254740994',
    });
  });

  it.each(['0', '-1', '1.0', '1e2', '10', '9999999999999999999'])('拒绝异常或超量件数 %s', (quantity) => {
    expect(returnBatch(rows, { [id]: '1', '2': quantity }).error).toBeTruthy();
  });

  it('已还清不能再次登记，空表不提交', () => {
    expect(returnBatch(rows, { '3': '1' }).error).toBeTruthy();
    expect(returnBatch(rows, {}).lines).toHaveLength(0);
  });
});
