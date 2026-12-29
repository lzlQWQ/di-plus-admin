import { beforeEach, describe, expect, it, vi } from 'vitest';
import { postRequest } from '/@/lib/axios';
import { allowed, canView, canWrite, dispatchStock, type DispatchAction } from '/@/api/business/stock/stock-api';
import { canDispatch, dispatchEligible, transferIssue } from '/@/components/business/stock/document-permissions';

const denied = vi.hoisted(() => new Set<string>());
vi.mock('/@/lib/axios', () => ({ postRequest: vi.fn() }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (key: string) => !denied.has(key),
    canViewField: (resource: string, key: string) => !denied.has(resource + '.' + key),
    canEditField: (resource: string, key: string) => !denied.has(resource + '.' + key),
  }),
}));

describe('配货与出库复核', () => {
  const row = { id: '9123456789012345678', version: 0, status: 'POSTED', received: 'false', priceApproved: 'false', financeApproved: 'false' };
  beforeEach(() => denied.clear());
  it('按箱合并仅限同仓同客户，保留原单标识与版本', () => {
    const first = { ...row, warehouseId: '10', customerId: '11' };
    const second = { ...first, id: '9123456789012345679', version: 3 };
    expect(transferIssue([first, second])).toBeUndefined();
    expect(transferIssue([first, { ...second, customerId: '12' }])).toBeTruthy();
    expect(transferIssue([first, { ...second, warehouseId: '20' }])).toBeTruthy();
    const documents = [first, second].map(({ id, version }) => ({ id, version }));
    dispatchStock('pack', { documents, capacity: 10, combineAllocations: true });
    expect(postRequest).toHaveBeenLastCalledWith('/admin/stock/allocate/packages', { documents, capacity: 10, combineAllocations: true });
  });
  it('销售强审复核独立权限、已存原因、状态及入库关联', () => {
    const draft = { ...row, status: 'DRAFT', reason: '复核后加急出库' };
    expect(allowed('sale', draft, 'forceapprove')).toBe(true);
    expect(allowed('sale', { ...draft, reason: '  ' }, 'forceapprove')).toBe(false);
    expect(allowed('sale', { ...draft, receiptLinked: true }, 'forceapprove')).toBe(false);
    expect(allowed('sale', { ...draft, status: 'APPROVED' }, 'forceapprove')).toBe(false);
    expect(allowed('salereturn', draft, 'forceapprove')).toBe(false);
    denied.add('stockSale.reason');
    expect(allowed('sale', draft, 'forceapprove')).toBe(false);
    denied.clear();
    denied.add('stock:sale:forceapprove');
    expect(allowed('sale', draft, 'forceapprove')).toBe(false);
    expect(allowed('sale', draft, 'approve')).toBe(true);
  });
  it('带出库凭图时，普通审核和强审均须独立凭图审核权限及凭图查看权', () => {
    const draft = { ...row, status: 'DRAFT', reason: '紧急复核' };
    const pictured = { ...draft, receiptImage: '1234567890123456789' };
    expect(canWrite('sale', 'receiptImage', true)).toBe(true);
    expect(allowed('sale', pictured, 'approve')).toBe(true);
    expect(allowed('sale', pictured, 'forceapprove')).toBe(true);
    for (const permission of ['stock:sale:proofApprove', 'stockSale.receiptImage']) {
      denied.add(permission);
      expect(allowed('sale', pictured, 'approve')).toBe(false);
      expect(allowed('sale', pictured, 'forceapprove')).toBe(false);
      expect(allowed('sale', draft, 'approve')).toBe(true);
      denied.clear();
    }
  });
  it('单据结果仅可见，撤权后不显示对应动作', () => {
    expect(canView('sale', 'priceApproved')).toBe(true);
    expect(canWrite('sale', 'priceApproved', false)).toBe(false);
    expect(canDispatch('sale', 'priceReview')).toBe(true);
    denied.add('stockSale.price');
    expect(canDispatch('sale', 'priceReview')).toBe(false);
    expect(canDispatch('sale', 'receive')).toBe(true);
    denied.add('stock:sale:receive');
    expect(canDispatch('sale', 'receive')).toBe(false);
    denied.add('stockSale.received');
    expect(canView('sale', 'received')).toBe(false);
  });
  it('跨仓复核关闭和目标新增，按箱复核颜色与来源权限', () => {
    expect(canDispatch('allocate', 'pack')).toBe(true);
    expect(canDispatch('allocate', 'relocate')).toBe(true);
    denied.add('stockAllocate.unit');
    expect(canDispatch('allocate', 'pack')).toBe(false);
    expect(canDispatch('allocate', 'ship')).toBe(true);
    denied.clear();
    denied.add('stockAllocate.color');
    expect(canDispatch('allocate', 'pack')).toBe(false);
    denied.add('stock:allocate:close');
    expect(canDispatch('allocate', 'relocate')).toBe(false);
    denied.clear();
    denied.add('stockTransferCreate.targetWarehouseId');
    expect(canDispatch('allocate', 'relocate')).toBe(false);
  });
  it('限制确认顺序和无权读取的标记', () => {
    expect(dispatchEligible('priceReview', row)).toBe(true);
    expect(dispatchEligible('financeReview', row)).toBe(false);
    expect(dispatchEligible('financeReview', { ...row, priceApproved: 'true' })).toBe(true);
    expect(dispatchEligible('undoPriceReview', { ...row, priceApproved: 'true', financeApproved: 'true' })).toBe(false);
    expect(dispatchEligible('receive', { ...row, status: 'APPROVED' })).toBe(false);
    expect(dispatchEligible('receive', { ...row, received: undefined })).toBe(false);
    expect(dispatchEligible('undoReceive', { ...row, received: 'true' })).toBe(true);
    expect(allowed('sale', { ...row, received: 'true' }, 'reverse')).toBe(false);
    expect(allowed('sale', row, 'reverse')).toBe(true);
  });
  it.each([
    ['ship', 'allocate/shipments'],
    ['pack', 'allocate/packages'],
    ['relocate', 'allocate/transfers'],
    ['receive', 'sale/reviews/receive'],
    ['undoFinanceReview', 'sale/reviews/undoFinanceReview'],
  ])('动作 %s 仅传精确主键、版本与业务参数', (action, path) => {
    const body = { documents: [{ id: row.id, version: row.version }] };
    dispatchStock(action as DispatchAction, body);
    expect(postRequest).toHaveBeenLastCalledWith('/admin/stock/' + path, body);
  });
});
