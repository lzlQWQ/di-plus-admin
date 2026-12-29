import { beforeEach, describe, expect, it, vi } from 'vitest';
import { freightAmount } from '/@/api/business/basic/freight/freight-model';
import { basicFreightApi } from '/@/api/business/basic/freight/freight-api';
import { basicTradeApi } from '/@/api/business/basic/trade/trade-api';
import { basicDeliveryAddressApi } from '/@/api/business/basic/delivery-address/delivery-address-api';
import { deliveryArchives, tradeKinds } from '/@/components/business/delivery/fields';
import { archives } from '/@/api/business/archive-import-api';
import { buildTree } from '/@/components/business/product/category-tree-select/tree';

const { put, get } = vi.hoisted(() => ({ put: vi.fn(), get: vi.fn() }));
vi.mock('/@/lib/axios', () => ({
  getRequest: get, putRequest: put, postRequest: vi.fn(), deleteRequest: vi.fn(), getDownload: vi.fn(),
}));

describe('运价和港口费用', () => {
  beforeEach(() => vi.clearAllMocks());
  it('审核、撤审和默认地址传递原始字符串主键及旧版本', () => {
    const ref = { id: '901001000000000007', version: 3 };
    basicFreightApi.approve(ref);
    basicFreightApi.revoke(ref);
    basicDeliveryAddressApi.updateDefault(ref);
    expect(put.mock.calls).toEqual([
      ['/admin/basic/freight/approval', ref],
      ['/admin/basic/freight/revocation', ref],
      ['/admin/basic/delivery-address/default', ref],
    ]);
  });

  it('按实际数量一次取整到分，大额报价保留乘积精度', () => {
    expect(freightAmount('0.335', 3)).toBe('1.01');
    expect(freightAmount('0.0000', 40)).toBe('0.00');
    expect(freightAmount('99999999999999.9999', 2147483647)).toBe('214748364699999999785251.64');
  });

  it('匹配和快照分开读取，不触发写入', () => {
    const input = { supplierId: '14', transportId: '20', depart: '甲', destination: '乙', date: '2026-12-29', qty: 1, unit: '箱' };
    basicFreightApi.match(input);
    basicFreightApi.history('100');
    expect(get.mock.calls).toEqual([['/admin/basic/freight/matches', input], ['/admin/basic/freight/100/history']]);
    expect(put).not.toHaveBeenCalled();
  });

  it('导入与表单顺序一致，审核状态和版本不参加新增', () => {
    const input = deliveryArchives.basicFreight.fields.map((field) => field.key);
    expect(input).toEqual(archives.basicFreight.columns.map((col) => col.field));
    expect(input).not.toContain('approvedFlag');
    expect(input).not.toContain('version');
    expect(input).toContain('price');
  });

  it('上级目录排除自身及后代，保留同级项目', () => {
    basicTradeApi.queryList();
    expect(get).toHaveBeenCalledWith('/admin/basic/trade/tree');
    const rows = [{ id: '1', version: 0 }, { id: '2', parentId: '1', version: 1 }, { id: '3', version: 2 }];
    expect(buildTree(rows, row => row.id, true, '1').map(row => row.id)).toEqual(['3']);
    expect(tradeKinds.map((option) => option.value)).toEqual(['港口', '港杂费', '船东', '运费', '进口费用', '出口费用', '外贸费用']);
  });
});
