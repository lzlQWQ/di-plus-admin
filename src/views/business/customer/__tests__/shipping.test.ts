import { describe, expect, it, vi } from 'vitest';
import { shippingIssue, shippingPatch, type ShippingAccess } from '../shipping';
import type { CustomerShippingRow } from '/@/api/business/customer/customer-model';

const access: ShippingAccess = {
  view: true, viewAddress: true, viewPreferred: true, edit: true, editAddress: true, editPreferred: true,
};

describe('客户收货地址授权、变更和边界', () => {
  const stored = [
    { id: '9007199254740993', shippingAddress: '一号仓', preferred: true },
    { id: '9007199254740994', shippingAddress: '二号仓', preferred: false },
  ];

  it('区分原样保留、清空、默认切换和删除一行', () => {
    const unchanged = () => false;
    expect(shippingPatch(stored, stored, access, unchanged)).toBeUndefined();
    expect(shippingPatch([], stored, access, unchanged)).toEqual([]);
    expect(shippingPatch([stored[1]], stored, access, unchanged)).toEqual([{ id: stored[1].id }]);
    const change = stored.map((row) => ({ ...row, preferred: !row.preferred }));
    expect(shippingPatch(change, stored, access, unchanged)).toEqual([
      { id: stored[0].id, preferred: false }, { id: stored[1].id, preferred: true },
    ]);
  });

  it('组无权时不触发动态列写入，单列只读时不提交该列，按主键配对动态值', () => {
    const write = vi.fn((row: CustomerShippingRow, original: CustomerShippingRow | undefined, output: CustomerShippingRow) => {
      expect(row.id).toBe(original?.id);
      if (!row.rowExtensions) return false;
      output.rowExtensions = row.rowExtensions;
      return true;
    });
    const withExtra = [{ ...stored[1], shippingAddress: '无权修改', rowExtensions: { test: ['更新'] } }, stored[0]];
    expect(shippingPatch(withExtra, stored, { ...access, edit: false }, write)).toBeUndefined();
    expect(shippingPatch(withExtra, stored, { ...access, view: false }, write)).toBeUndefined();
    expect(write).not.toHaveBeenCalled();
    expect(shippingPatch(withExtra, stored, { ...access, editAddress: false }, write)).toEqual([
      { id: stored[1].id, rowExtensions: { test: ['更新'] } }, { id: stored[0].id },
    ]);
  });

  it('最多 50 个地址，每行 500 字，禁止空白、换行、重复和多个默认地址', () => {
    const full = Array.from({ length: 50 }, (_, index) => ({ shippingAddress: String(index).padStart(500, '0') }));
    expect(shippingIssue(full, access)).toBeUndefined();
    expect(shippingIssue([...full, { shippingAddress: '超出' }], access)).toContain('50');
    expect(shippingIssue([{ shippingAddress: '址'.repeat(501) }], access)).toContain('500');
    expect(shippingIssue([{ shippingAddress: '   ' }], access)).toContain('不能为空');
    expect(shippingIssue([{ shippingAddress: '一号仓\n二号仓' }], access)).toContain('换行');
    expect(shippingIssue([...stored, { shippingAddress: ' 一号仓 ' }], access)).toContain('重复');
    expect(shippingIssue(stored.map((row) => ({ ...row, preferred: true })), access)).toContain('一个默认');
    expect(shippingIssue([{ id: '123' }], { ...access, viewAddress: false, editAddress: false })).toBeUndefined();
  });
});
