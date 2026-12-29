import { describe, expect, it, vi } from 'vitest';
import { putRequest } from '/@/lib/axios';
import { customApi } from '/@/api/business/order/custom/custom-api';
import { actions, allowedActions, cooperationSource, headerBody, lineBody, type Action, type CustomOrder } from '/@/api/business/order/custom/custom-model';

vi.mock('/@/lib/axios', () => ({ putRequest: vi.fn() }));

describe('定制与生产通知', () => {
  it('每个动作仅调用一次对应的 PUT 接口，只提交单据主键和版本', () => {
    const doc = { id: '823456789012345678', version: 0, remark: '不应随动作提交' };
    for (const op of Object.keys(actions) as Action[]) {
      vi.mocked(putRequest).mockClear();
      void customApi.transition(op, doc);
      expect(putRequest).toHaveBeenCalledTimes(1);
      const endpoint = op === 'technical' ? 'technical-snapshot' : op;
      expect(putRequest).toHaveBeenCalledWith('/admin/order/custom/' + endpoint, { id: doc.id, version: 0 });
    }
  });
  it('外协按生成生产单逐组取原始行键，缺行、错版、重复及撤转时均拒绝', () => {
    const first = { productionId: '55', productionLineId: '123456789012345678', productionVersion: 0 };
    const second = { ...first, productionLineId: '15' };
    const doc: CustomOrder = { id: '8', version: 2, kind: 'NOTICE', status: 'PRODUCED', lines: [first, second, { productionId: '66' }] };
    expect(cooperationSource(doc, first)).toEqual({ id: '55', version: 0, ids: [first.productionLineId, '15'] });
    expect(cooperationSource({ ...doc, status: 'FINANCED' }, first)).toBeUndefined();
    for (const line of [first, { productionId: '55' }, { ...second, productionVersion: 1 }]) {
      expect(cooperationSource({ ...doc, lines: [first, line] }, first)).toBeUndefined();
    }
  });
  it('仅已保存草稿且有编辑和带入权限才可操作，普通保存不回写技术资料', () => {
    const draft = { id: '1', version: 2, status: 'DRAFT', technicalData: [{ itemCode: 'KH-01', version: 3 }] };
    expect(allowedActions(draft, (key) => ['update', 'technical'].includes(key))).toEqual(['technical']);
    expect(allowedActions(draft, (key) => key === 'technical')).toEqual([]);
    expect(allowedActions({ status: 'DRAFT' }, () => true)).not.toContain('technical');
    expect(allowedActions({ ...draft, status: 'SUBMITTED' }, () => true)).not.toContain('technical');
    expect(headerBody(draft, () => true)).not.toHaveProperty('technicalData');
  });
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
