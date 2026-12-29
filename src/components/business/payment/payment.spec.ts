import { describe, it, expect, vi } from 'vitest';
import { categoryTree, formatValue, patch, paymentPages } from '/@/constants/business/basic/pay-method/pay-method-const';
vi.mock('/@/lib/axios', () => ({ getRequest: vi.fn(), putRequest: vi.fn(), deleteRequest: vi.fn(), postRequest: vi.fn() }));

describe('结算与收款账户', () => {
  it('不同付款组独立展示，移动时排除自身与整个下级树', () => {
    const groups = [
      { id: '1', name: '单据', version: 0 },
      { id: '2', name: '外协', version: 0, parentId: '1' },
      { id: '3', name: '费用', version: 0 },
    ];
    expect(categoryTree(groups).map((g) => g.title)).toEqual(['单据', '费用']);
    expect(categoryTree(groups)[0].children[0].title).toBe('外协');
    expect(categoryTree(groups, '1').map((g) => g.value)).toEqual(['3']);
  });
  it('既有记录不允许越权写入及修改审核结果', () => {
    const before = { id: '109999999999999999', version: 2, approved: false, accountId: '13', payee: '旧户名', remark: '申请' };
    expect(
      patch('partnerAccountChange', before, { ...before, approved: true, accountId: '20', payee: '新户名', remark: '' }, (key) => key !== 'payee')
    ).toEqual({ remark: '' });
  });
  it('新建时保留 false、零和字符串主键，原账户版本随选择传入', () => {
    expect(
      patch('partnerAccountChange', {}, { supplier: false, accountId: '09999999999999999', accountVersion: 0, bankAccount: '000123' }, () => true)
    ).toEqual({ supplier: false, accountId: '09999999999999999', accountVersion: 0, bankAccount: '000123' });
    expect(patch('basicPurpose', {}, { enabled: false, code: ' ', name: ' 收款 ', systemPreset: true }, () => true)).toEqual({
      enabled: false,
      name: '收款',
    });
  });
  it('变更前后只提交实际差异，保留零税率与停用状态，不回传遮罩', () => {
    const before = { accountId: '42', accountVersion: 0, beforeBankAccount: '****0001', beforePayee: '甲', beforeStatus: 1,
      beforeActualTaxRate: '5', beforeInvoiceType: 'NORMAL', beforeBankCode: '0009' };
    expect(patch('partnerAccountChange', {}, { ...before, bankAccount: '****0001', payee: '甲',
      status: 0, actualTaxRate: '0', invoiceType: 'NORMAL', bankCode: '' }, () => true))
      .toEqual({ accountId: '42', accountVersion: 0, status: 0, actualTaxRate: '0', bankCode: null });
    expect(formatValue('beforeInvoiceType', before)).toBe('普票');
    expect(formatValue('beforeStatus', before)).toBe('启用');
  });
  it('普通编辑不允许夹带跨组移动或变更节点类型', () => {
    const old = { id: '031', version: 0, category: true };
    expect(patch('basicPayMethod', old, { ...old, category: false, parentId: '2', sortOrder: 0, name: '方式' }, () => true)).toEqual({
      name: '方式',
    });
    expect(patch('basicPayMethod', {}, { category: true, sortOrder: 0, ncCode: '旧值', ncName: '旧值' }, () => true)).toEqual({
      category: true,
      sortOrder: 0,
    });
  });
  it('关联名称无权时不以主键回显，各页表号独立', () => {
    expect(formatValue('archiveId', { archiveId: '1234' })).toBe('—');
    expect(formatValue('parentId', { parentId: '1234' })).toBe('—');
    expect(new Set(Object.values(paymentPages).map((page) => page.table)).size).toBe(3);
  });
});
