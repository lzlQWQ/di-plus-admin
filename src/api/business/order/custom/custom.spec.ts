import { describe, expect, it } from 'vitest';
import { allowedActions, headerBody, lineBody } from '/@/api/business/order/custom/custom-model';

describe('定制与生产通知', () => {
  it('按状态、来源和操作授权分离财审和转产', () => {
    expect(allowedActions({ kind: 'CUSTOM', status: 'FINANCED' }, () => true)).toEqual(['unfinance']);
    expect(allowedActions({ kind: 'NOTICE', status: 'FINANCED' }, (op) => op === 'produce')).toEqual(['produce']);
    expect(allowedActions({ kind: 'NOTICE', status: 'PRODUCED' }, () => true)).toEqual(['reverse']);
    expect(allowedActions({ kind: 'NOTICE', status: 'DRAFT' }, () => false)).toEqual([]);
  });
  it('只提交来源版本及销售行键，禁止覆盖销售派生值', () => {
    const doc = headerBody(
      { kind: 'NOTICE', salesId: '812345678901234567', salesVersion: 3, customerId: '11', dueDate: '2026-12-29' },
      (k) => k !== 'remark'
    );
    expect(doc).toEqual({ kind: 'NOTICE', salesId: '812345678901234567', salesVersion: 3 });
    expect(lineBody({ salesLineId: '234', skuId: '99', quantity: '999' }, true, (k) => k !== 'lineRemark')).toEqual({ salesLineId: '234' });
    expect(lineBody({ id: '1', salesLineId: '234', quantity: '999' }, true, () => true)).toEqual({ id: '1', lineRemark: '' });
  });
  it('只提交允许修改的列并保留十进制精度', () => {
    const line = lineBody({ id: '2', quantity: '9999999999999999.00000001', skuId: '1', lineRemark: '隐藏' }, false, (k) => k === 'quantity');
    expect(line).toEqual({ id: '2', quantity: '9999999999999999.00000001' });
  });
});
