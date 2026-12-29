import { beforeEach, describe, expect, it, vi } from 'vitest';
import { noticeApi } from '/@/api/business/notice/notice-api';
import type { Notice } from '/@/api/business/notice/notice-model';
import { useAccess } from '../access';

const mocks = vi.hoisted(() => ({ blocked: new Set<string>(), post: vi.fn() }));
vi.mock('/@/lib/axios', () => ({ postRequest: mocks.post, getRequest: vi.fn(), putRequest: vi.fn(), getDownload: vi.fn() }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (op: string) => !mocks.blocked.has(op),
    canViewField: (resource: string, key: string) => !mocks.blocked.has(resource + '.' + key),
    canEditField: (resource: string, key: string) => !mocks.blocked.has(resource + '.write.' + key),
  }),
}));

const row: Notice = {
  id: '9007199254740993001', version: 2, warehouseId: '101', sourceType: 'plan', sourceId: '201', status: 'DRAFT',
  lines: [{ id: '301', demand: '201/11/12', quantity: '2' }],
};
beforeEach(() => {
  mocks.blocked.clear();
  mocks.post.mockReset();
});

describe('申请、配库和强制出库', () => {
  it('拆批需要原申请修改量、子单新增量、审批和计划日期填写权限', () => {
    const { allowed } = useAccess('fabric');
    expect(allowed(row, 'split')).toBe(true);
    for (const permission of ['notice:fabric:approve','noticeFabric.write.quantity','noticeFabricCreate.write.quantity','noticeFabricCreate.write.dueDate']) {
      mocks.blocked.add(permission);
      expect(allowed(row, 'split')).toBe(false);
      mocks.blocked.clear();
    }
    expect(allowed({ ...row, allotNumbers: ['TR-001'] }, 'split')).toBe(false);
  });
  it('禁止绕过强制复核，撤回还须原因修改权', () => {
    const { allowed } = useAccess('accessory');
    const pending = { ...row, status: 'ALLOCATED', forceReason: '紧急' };
    expect(allowed(pending, 'forceReview')).toBe(true);
    expect(allowed(pending, 'undoForce')).toBe(true);
    for (const op of ['transfer','release','void','forceOut'] as const) expect(allowed(pending, op)).toBe(false);
    mocks.blocked.add('noticeAccessory.write.forceReason');
    expect(allowed(pending, 'undoForce')).toBe(false);
    mocks.blocked.add('supply:issue:add');
    expect(allowed(pending, 'forceReview')).toBe(false);
  });
  it('自动发料仍需配库权限，标签遵循批次和逐列授权', () => {
    const { allowed, view, write } = useAccess('fabric');
    const approved = { ...row, status: 'APPROVED' };
    expect(allowed(approved, 'autoIssue')).toBe(true);
    expect(write('frameCode', true)).toBe(false);
    const accessory = useAccess('accessory');
    expect(accessory.write('frameCode', true)).toBe(true);
    mocks.blocked.add('stockFrame.barcode');
    expect(accessory.write('frameCode', true)).toBe(false);
    expect(write('scanCode', true)).toBe(true);
    mocks.blocked.add('notice:fabric:allocate');
    expect(allowed(approved, 'autoIssue')).toBe(false);
    expect(write('scanCode', true)).toBe(false);
    mocks.blocked.add('noticeFabric.lotId');
    expect(view('scanCode')).toBe(false);
  });
  it('转单只提交标识、版本与本批参数，不复制来源内容', async () => {
    const plan = { splitLineId: '301', splitQuantity: '0.00000001', planDate: '2026-12-31' };
    await noticeApi('fabric').transition('split', row, undefined, plan);
    expect(mocks.post).toHaveBeenCalledWith('/admin/notice/fabric/transitions/split', { id: row.id, version: row.version, ...plan });
  });
});
