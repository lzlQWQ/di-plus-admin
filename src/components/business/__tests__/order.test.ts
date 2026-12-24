import { describe, it, expect, vi } from 'vitest';
vi.mock('/@/lib/axios', () => ({ getRequest: vi.fn(), postRequest: vi.fn(), deleteRequest: vi.fn(), getDownload: vi.fn(), putRequest: vi.fn() }));
import { getRequest, postRequest, deleteRequest, putRequest } from '/@/lib/axios';
import { kinds, orderApi, lineKeys, headerKeys, actions, importColumns, transitions, type Kind } from '/@/api/business/order/order-api';

describe('单据边界', () => {
  it.each([
    ['fabricRequisition', 'fabric-requisition'],
    ['accessoryRequisition', 'accessory-requisition'],
    ['fabricPurchase', 'fabric-purchase'],
    ['accessoryPurchase', 'accessory-purchase'],
    ['productionOrder', 'production-order'],
  ] as [Kind, string][])('%s 的查询、写入和流转隔离', (kind, slug) => {
    const api = orderApi(kind);
    const path = '/admin/order/' + slug;
    const row = { id: '860724000002042', version: 6 };
    api.detail(row.id);
    expect(getRequest).toHaveBeenLastCalledWith(path + '/' + row.id);
    api.save({}, false);
    expect(postRequest).toHaveBeenLastCalledWith(path, {});
    api.save(row, true);
    expect(putRequest).toHaveBeenLastCalledWith(path, row);
    api.action('delete', row);
    expect(deleteRequest).toHaveBeenLastCalledWith(path, row);
    for (const op of Object.keys(actions).filter((k) => k !== 'delete')) {
      api.action(op, row);
      expect(putRequest).toHaveBeenLastCalledWith(path + '/' + op, row);
    }
  });
  it('五套列配置和菜单权限不混用', () => {
    const all = Object.values(kinds);
    expect(new Set(all.map((v) => v.tableId)).size).toBe(5);
    expect(new Set(all.map((v) => v.perm)).size).toBe(5);
  });
  it('单号、状态、金额与人员审计字段只读，导入无越权列', () => {
    const writable = new Set<string>([...headerKeys, ...lineKeys]);
    for (const k of ['orderNo', 'status', 'approvedBy', 'financeBy', 'totalAmount', 'amount', 'createBy', 'updateBy'])
      expect(writable.has(k)).toBe(false);
    for (const c of importColumns) expect(c.field === 'groupKey' || writable.has(c.field)).toBe(true);
  });
  it('已审核单据不能删除，结案和作废均有逆向入口', () => {
    expect(transitions.DRAFT).toContain('delete');
    expect(transitions.APPROVED).not.toContain('delete');
    expect(transitions.FINANCED).not.toContain('delete');
    expect(transitions.CLOSED).toEqual(['reopen']);
    expect(transitions.CANCELLED).toEqual(['restore']);
  });
});
