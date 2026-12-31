import { describe, expect, it } from 'vitest';
import { orderCreationAccess } from '../creation-access';

const allowed = {
  production: true, requisition: false, canAdd: true, archive: true, party: true, canListItem: true,
  createField: (_key: string) => true, stage: true, pairs: true,
};

describe('订单入口与缺权提示', () => {
  it('操作权收回时不提示隐藏入口，权限恢复后重算', () => {
    expect(orderCreationAccess({ ...allowed, canAdd: false })).toEqual({ manual: false, importable: false, copyable: false, hint: '' });
    expect(orderCreationAccess(allowed)).toEqual({ manual: true, importable: true, copyable: true, hint: '' });
  });
  it('明确列出角色缺少的客户引用、开单日期和交货日期', () => {
    const result = orderCreationAccess({ ...allowed, party: false, createField: key => !['partyId', 'orderDate', 'deliveryDate'].includes(key) });
    expect(result.manual || result.copyable || result.importable).toBe(false);
    expect(result.hint).toContain('客户的查询和引用权限');
    expect(result.hint).toContain('客户、开单日期、交货日期');
    expect(result.hint).not.toMatch(/partyId|orderDate|deliveryDate/);
  });
  it.each(['color', 'sizeName'])('生产订单无法填 %s 时避免进入不能选款的手工单', field => {
    const result = orderCreationAccess({ ...allowed, createField: key => key !== field });
    expect(result).toMatchObject({ importable: true, copyable: true, manual: false });
    expect(result.hint).toContain(field === 'color' ? '颜色' : '尺码');
  });
  it('仅有旧查询权或缺配码查看时说明原因，不能带出隐藏款类名称', () => {
    const stage = orderCreationAccess({ ...allowed, stage: false });
    expect(stage.hint).toContain('款类');
    expect(stage.hint).not.toMatch(/正式款|设计款/);
    expect(stage.manual).toBe(false);
    const pairs = orderCreationAccess({ ...allowed, pairs: false });
    expect(pairs.hint).toContain('启停状态');
    expect(pairs.manual).toBe(false);
  });
  it('不要求申购单预选供应商，不向采购单施加生产配码限制', () => {
    const purchase = { ...allowed, production: false, stage: false, pairs: false, createField: (key: string) => !['color', 'sizeName'].includes(key) };
    expect(orderCreationAccess(purchase).manual).toBe(true);
    expect(orderCreationAccess({ ...purchase, party: false }).hint).toContain('供应商');
    expect(orderCreationAccess({ ...purchase, party: false, requisition: true }).manual).toBe(true);
    expect(orderCreationAccess({ ...purchase, party: false, requisition: true, createField: key => key !== 'requestType' }).hint).toContain('申购类型');
  });
  it('缺少明细物料显示列时保留原导入规则，复制新增仍受限', () => {
    const access = orderCreationAccess({ ...allowed, production: false, canListItem: false });
    expect(access).toMatchObject({ importable: true, copyable: false, manual: false });
    expect(access.hint).toContain('物料');
    expect(orderCreationAccess({ ...allowed, archive: false }).importable).toBe(false);
  });
});
