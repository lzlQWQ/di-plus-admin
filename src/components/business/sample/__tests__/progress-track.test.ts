import { describe, expect, it, vi } from 'vitest';
import { canTrackProgress, trackProgress } from '/@/api/business/sample/repair';
import { getRequest } from '/@/lib/axios';

vi.mock('/@/lib/axios', () => ({ getRequest: vi.fn() }));

describe('样板节点跟踪', () => {
  it('排期、进度、样单和员工来源均有权才显示跟踪操作', () => {
    const rights = (missing = '') => ({
      hasPermission: (key: string) => key !== missing,
      canViewField: (resource: string, key: string) => resource + '.' + key !== missing,
    });
    expect(canTrackProgress(rights())).toBe(true);
    for (const missing of [
      'sample:progress:track', 'sample:schedule:query', 'sample:progress:query', 'sample:order:query', 'system:user:query', 'support:dict:query',
      'sampleOrder.number', 'sampleProgress.date', 'sampleProgress.lines', 'sampleSchedule.endDate', 'sampleSchedule.quantity', 'systemUser.realName',
    ]) {
      expect(canTrackProgress(rights(missing))).toBe(false);
    }
  });

  it('使用样品订单字符串主键查询，不传人员、部门或客户端汇总数量', async () => {
    await trackProgress('990000000000000012');
    expect(getRequest).toHaveBeenCalledWith('/admin/sample/schedule/orders/990000000000000012/progress');
  });
});
