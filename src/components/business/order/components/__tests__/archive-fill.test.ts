import { describe, expect, it } from 'vitest';
import { addressContract, contractSuggestions, previewFill, styleSuggestions } from '../archive-fill';
import type { Item } from '/@/api/business/product/item/item-model';

const base: Item = {
  id: '9', version: 1, disabledFlag: false, productYear: 2026,
  customers: [
    { customerId: '11', customerItemCode: 'A', primaryFlag: true },
    { customerId: '12', customerItemCode: 'B' },
  ],
  factories: [{ factoryId: '13', factoryName: '一厂' }],
  brands: [{ brandId: '23', brandName: '甲', primaryFlag: true }],
};

describe('档案带入', () => {
  const order = { partyId: '13', supplierAddressId: '21', terms: '原条款' };
  const address = { id: '21', version: 0, supplierId: '13', covenantId: '888', covenantName: '面料采购单 · 定制合同', disabledFlag: false };
  const clause = { id: '888', version: 0, covenantType: '面料采购单', name: '定制合同', covenant: '新条款', covenantEn: 'Sample', disabledFlag: false };
  it('地址合同只认当前供应商、地址及关联键，历史文本不能猜，明文授权撤回即失效', () => {
    expect(addressContract(order, address, () => true)).toBe('888');
    expect(addressContract(order, { ...address, supplierId: '99' }, () => true)).toBeUndefined();
    expect(addressContract(order, { ...address, id: '22' }, () => true)).toBeUndefined();
    expect(addressContract(order, { ...address, disabledFlag: true }, () => true)).toBeUndefined();
    expect(addressContract(order, { ...address, covenantId: null }, () => true)).toBeUndefined();
    expect(addressContract(order, address, (_, key) => key !== 'covenantName')).toBeUndefined();
  });
  it('采购模板严格匹配单据类型、关联、启用与来源可见性', () => {
    expect(contractSuggestions('888', '辅料采购单', clause, () => true, '供应商地址')).toEqual([]);
    expect(contractSuggestions('999', '面料采购单', clause, () => true, '供应商地址')).toEqual([]);
    expect(contractSuggestions('888', '面料采购单', { ...clause, disabledFlag: true }, () => true, '供应商地址')).toEqual([]);
    expect(contractSuggestions('888', '面料采购单', clause, (_, key) => key !== 'covenantType', '供应商地址')).toEqual([]);
  });
  it('地址合同补空且不覆盖旧条款，分别按正文来源与目标授权裁剪', () => {
    const candidates = contractSuggestions('888', '面料采购单', clause, (_, key) => key !== 'covenantEn', '供应商地址');
    expect(previewFill(order, candidates, () => true).map((row) => [row.field, row.selected])).toEqual([
      ['covenantId', true], ['terms', false],
    ]);
    expect(previewFill(order, candidates, (key) => key !== 'terms').map((row) => row.field)).toEqual(['covenantId']);
  });
  it('按单据客户精确匹配，主客户不替代其他客户', () => {
    const rows = styleSuggestions(base, '12', () => true);
    expect(rows.find((x) => x.field === 'customerStyle')?.value).toBe('B');
    expect(styleSuggestions(base, '99', () => true).some((x) => x.field === 'customerStyle')).toBe(false);
  });
  it('多厂、停用和无权来源不推断', () => {
    const item = { ...base, factories: [...base.factories!, { factoryId: '14', factoryName: '二厂' }] };
    const result = styleSuggestions(item, '12', (_, field) => !['customerItemCode', 'primaryFlag'].includes(field));
    expect(result.map((row) => row.field)).toEqual(['yearName']);
    expect(styleSuggestions({ ...item, disabledFlag: true }, '12', () => true)).toEqual([]);
  });
  it('汇率和税率仅小数尾零不同不提示替换', () => {
    expect(previewFill({ exchangeRate: '0.0000001100', taxRate: '0.00' }, [
      { field: 'exchangeRate', value: '0.00000011', text: '0.00000011', source: '币种' },
      { field: 'taxRate', value: '0', text: '0', source: '供应商' },
    ], () => true)).toEqual([]);
  });
  it('只勾选空值，忽略相同、超长及只读字段，关联不回显主键', () => {
    const rows = previewFill({ customerStyle: '旧号', yearName: '2026', factoryId: '123456' }, [
      ...styleSuggestions(base, '12', () => true),
      { field: 'phone', value: '1'.repeat(81), text: '超长', source: '客户' },
      { field: 'contactName', value: '甲', text: '甲', source: '客户' },
    ], (k) => k !== 'brandId');
    expect(rows.map((r) => [r.field, r.selected])).toEqual([['customerStyle', false], ['factoryId', false], ['contactName', true]]);
    expect(rows[1].previous).toBe('已填写');
  });
});
