import { describe, it, expect, vi } from 'vitest';
import { approvalAccess, taskAccess, type ApprovalHistory } from '/@/api/business/tasks/tasks-model';
import { taskApi } from '/@/api/business/tasks/tasks-api';

const calls = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }));
vi.mock('/@/lib/axios', () => ({ getRequest: calls.get, putRequest: calls.put, postRequest: vi.fn(), getDownload: vi.fn() }));

const pending: ApprovalHistory = { revision: 0, version: 1, pending: true, restartable: false, retryable: false, records: [] };
const actor = (...denied: string[]) => ({
  id: '31',
  permissionsReady: true,
  hasPermission: (permission: string) => !denied.includes(permission),
  canViewField: (resource: string, field: string) => !denied.includes(resource + '.' + field),
  canEditField: (resource: string, field: string) => !denied.includes(resource + '.' + field + '.edit'),
});

describe('订单审批轨迹', () => {
  it('来源类型、单号及状态分别授权', () => {
    for (const key of ['order:task:query', 'order:task:approval', 'order:fabricpurchase:query', 'fabricPurchase.orderNo', 'fabricPurchase.status', 'tradeApproval.action']) {
      const rights = approvalAccess(actor(key), 'fabricPurchase');
      expect(rights.visible()).toBe(false);
      expect(rights.allowed('copy', pending)).toBe(false);
    }
    expect(approvalAccess(actor('order:fabricpurchase:query'), 'accessoryPurchase').visible()).toBe(true);
  });
  it('重试单独核对原审核和失败标记', () => {
    const failed = { ...pending, pending: false, retryable: true };
    const rights = approvalAccess(actor(), 'productionOrder');
    expect(rights.allowed('retry', pending)).toBe(false);
    expect(rights.allowed('retry', failed)).toBe(true);
    expect(rights.allowed('approve', failed)).toBe(false);
    expect(approvalAccess(actor('order:productionorder:approve'), 'productionOrder').allowed('retry', failed)).toBe(false);
  });
  it('驳回意见、原单原因及抄送人员分权', () => {
    for (const denied of ['tradeApproval.opinion.edit', 'productionOrder.reason', 'productionOrder.reason.edit', 'order:productionorder:reject']) {
      expect(approvalAccess(actor(denied), 'productionOrder').allowed('reject', pending)).toBe(false);
    }
    for (const denied of ['tradeApproval.copyUserName.edit', 'system:user:query', 'systemUser.realName']) {
      expect(approvalAccess(actor(denied), 'productionOrder').allowed('copy', pending)).toBe(false);
    }
    expect(approvalAccess(actor(), 'productionOrder').allowed('restart', { ...pending, pending: false, restartable: true })).toBe(true);
  });
  it('任务仓库也要有来源查询权', () => {
    for (const denied of ['productionOrder.orderNo', 'basic:warehouse:query', 'basicWarehouse.name', 'orderTask.warehouseId']) {
      expect(taskAccess(actor(denied)).write('warehouseId')).toBe(false);
    }
  });
  it('动作、版本和字符串主键准确发送', () => {
    const body = { id: '9007199254740997', version: 9, revision: 3 };
    taskApi.decide('retry', body);
    expect(calls.put).toHaveBeenCalledWith('/admin/order/task/approvals/retries', body);
    taskApi.issue('fabric', body.id, body.version);
    expect(calls.get).toHaveBeenCalledWith('/admin/order/task/9007199254740997/fabric-issues', { version: 9 });
    taskApi.receipt(body.id, body.version, 'BG');
    expect(calls.get).toHaveBeenCalledWith('/admin/order/task/9007199254740997/receipts', { version: 9, keyword: 'BG' });
  });
});
