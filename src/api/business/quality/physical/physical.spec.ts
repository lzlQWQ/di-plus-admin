import { describe, expect, it } from 'vitest';
import { allowedMoves, patchLine, type Physical } from './physical-model';
describe('独立物测', () => {
  it('入库盘点未解除前不能反审或再次生成', () => {
    const row = { id: '10', version: 1, status: 'APPROVED', sourceType: 'Inbound', sourceId: '20', sourceNumber: 'IN-20' } as Physical;
    expect(allowedMoves(row)).toEqual(['unapprove', 'count']);
    expect(allowedMoves({ ...row, countId: '30' })).toEqual(['cancelCount']);
    expect(allowedMoves({ ...row, sourceType: 'MpsLine' })).toEqual(['unapprove']);
    expect(allowedMoves({ ...row, sourceType: 'FabricPurchase' })).toEqual(['unapprove']);
    expect(allowedMoves({ ...row, sourceType: 'AccessoryPurchase', status: 'WAIT' })).toEqual(['generate', 'reject', 'close', 'void']);
    expect(allowedMoves({ ...row, sourceType: 'OrderColor' })).toEqual(['unapprove']);
    expect(allowedMoves({ ...row, status: 'CLOSED' })).toEqual(['reopen', 'void']);
  });
  it('无权值不提交，清空和数值零有独立含义', () => {
    const row = { rowKey: '9007199254740993', testName: '隐私', measured: '0', lowerLimit: null };
    const out = patchLine(row, { ...row, measured: '1', lowerLimit: '-1' }, (key, add) => !add && key !== 'testName');
    expect(out).toEqual({ rowKey: row.rowKey, measured: '0', lowerLimit: '' });
    expect(patchLine({ testName: '项目', measured: '0' }, undefined, (key, add) => add && key === 'testName')).toEqual({ testName: '项目' });
  });
});
