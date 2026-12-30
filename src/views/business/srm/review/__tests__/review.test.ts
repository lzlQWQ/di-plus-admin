import { describe, expect, it, vi } from 'vitest';
import { batchIssue, display, keepItem, keepResults, reviewAccess } from '/@/constants/business/srm/review/review-const';
import type { ReviewTask } from '/@/api/business/srm/review/review-model';
import { reviewApi } from '/@/api/business/srm/review/review-api';
import { getRequest, putRequest, postRequest } from '/@/lib/axios';

vi.mock('/@/lib/axios', () => ({ getRequest: vi.fn(), putRequest: vi.fn(), postRequest: vi.fn() }));

const task: ReviewTask = {
  id: '90071992547409931',
  version: 7,
  status: 'PENDING',
  center: 'SUPPLY',
  kind: 'PERIOD',
  scoreVersion: 6,
  canKeep: true,
  canScore: true,
  ownerName: '张三',
  extensions: { old: ['资料'] },
};
const first: ReviewTask = { ...task, id: '90071992547409932', kind: 'FIRST', canKeep: false };
const reviewing: ReviewTask = { ...task, id: '90071992547409933', inApproval: true, canKeep: false };
function access(hidden: string[] = [], operations: string[] = [], edit = true) {
  return reviewAccess({
    permissionsReady: true,
    hasPermission: (key) => !operations.includes(key),
    canViewField: (resource, key) => !hidden.includes(resource + '.' + key),
    canEditField: () => edit,
  });
}

describe('供应商评估待办', () => {
  it('分离单条、批量、提交评估与凭据权限', () => {
    const single = access([], ['srm:review:batchKeep', 'srm:score:submit']);
    expect(single.keep(false)).toBe(true);
    expect(single.keep(true)).toBe(false);
    expect(single.score()).toBe(false);
    expect(single.source()).toBe(true);
    const batch = access([], ['srm:review:keep']);
    expect(batch.keep(true)).toBe(true);
    expect(batch.keep(false)).toBe(false);
    expect(access([], [], false).keep(true)).toBe(false);
    expect(access(['srmReview.reason']).keep(false)).toBe(false);
    expect(access(['srmReview.relationId']).score()).toBe(false);
    expect(access(['srmReview.applicationId']).source()).toBe(false);
    expect(access([], ['srm:score:query']).source()).toBe(false);
    const hiddenSource = access(['srmScore.applicationId']);
    expect(hiddenSource.source()).toBe(false);
    expect(hiddenSource.keep(false)).toBe(true);
    expect(hiddenSource.score()).toBe(true);
    expect(access([], ['srm:review:query']).view('status')).toBe(false);
    expect(access(['systemUser.realName']).view('receiverName')).toBe(false);
    expect(access(['systemUser.realName']).view('ownerName')).toBe(false);
  });
  it('首评、在审、冻结、无权、缺少状态时均不开放单条保持', () => {
    const { keepIssue } = access();
    expect(keepIssue(task)).toBe('');
    expect(keepIssue(first)).toContain('首次');
    expect(keepIssue(reviewing)).toContain('审批');
    expect(keepIssue({ ...task, status: 'FROZEN' })).toBeTruthy();
    expect(keepIssue({ ...task, status: undefined })).toBeTruthy();
    expect(keepIssue({ ...task, canKeep: undefined })).toBeTruthy();
    expect(access(['srmReview.inApproval']).keepIssue(reviewing)).not.toContain('审批');
  });
  it('供方和分类依赖来源权限，状态、截止日决定派生字段与可用动作', () => {
    expect(access(['partnerSupplier.name', 'partnerFactory.name']).view('archiveName')).toBe(false);
    expect(access(['partnerSupplier.name']).view('archiveName')).toBe(true);
    expect(access(['srmDirectory.firstName']).view('categoryPath')).toBe(false);
    expect(access([], ['srm:directory:query']).view('categoryPath')).toBe(false);
    expect(access(['srmReview.dueDate']).view('overdue')).toBe(false);
    expect(access(['srmReview.status']).view('finished')).toBe(false);
    expect(access(['srmReview.status']).view('unclaimed')).toBe(false);
    expect(access(['srmReview.inApproval']).keep(true)).toBe(false);
    expect(access(['srmReview.inApproval']).score()).toBe(false);
  });
  it('批量只接收二至一百条待评，对混选行保留服务端逐行检查', () => {
    expect(batchIssue([task])).toBeTruthy();
    expect(batchIssue([first, reviewing])).toContain('未在审的周期复评');
    expect(batchIssue([task, first, reviewing])).toBe('');
    expect(batchIssue([task, { ...first, status: 'KEPT' }])).toBeTruthy();
    expect(batchIssue(Array.from({ length: 101 }, (_, i) => ({ ...task, id: 'task' + i })))).toContain('100');
    const rows = keepResults(
      [task, first, reviewing],
      [
        { id: first.id, success: false, message: '首次不可保持' },
        { id: task.id, success: true, message: '已保持' },
      ]
    );
    expect(rows.map((row) => row.success)).toEqual([true, false, false]);
    expect(rows[1].message).toContain('首次');
    expect(rows[2].message).toContain('刷新核对');
  });
  it('仅提交行标识、原版本、保持依据，保留长整型标识及零版本', () => {
    const payload = keepItem({ ...task, version: 0 }, '  本期无变动  ');
    expect(payload).toEqual({ id: '90071992547409931', version: 0, reason: '本期无变动' });
    reviewApi.keep(payload);
    reviewApi.batchKeep([payload, keepItem(first, '核对')]);
    expect(putRequest).toHaveBeenCalledWith('/admin/srm/review/keep', payload);
    expect(putRequest).toHaveBeenCalledWith('/admin/srm/review/batch-keep', { items: [payload, { id: first.id, version: 7, reason: '核对' }] });
  });
  it('按原组合、中心、逾期和提醒失败筛选，补扫独立调用', () => {
    const query = { relationId: task.id, center: task.center, pageNum: 1, pageSize: 10, overdue: false, noticeFailed: true };
    reviewApi.queryPage(query);
    expect(getRequest).toHaveBeenCalledWith('/admin/srm/review/page', query);
    reviewApi.scan();
    expect(postRequest).toHaveBeenCalledWith('/admin/srm/review/scans');
  });
  it('仅以双中心标记判定完成，缺失布尔值不能推为否', () => {
    expect(display({ ...task, status: 'KEPT', finished: false }, 'finished')).toBe('未完成');
    expect(display({ ...task, finished: true }, 'finished')).toBe('已评估');
    expect(display(task, 'finished')).toBe('—');
    expect(display(task, 'center')).toBe('供应链中心');
    expect(display(task, 'overdue')).toBe('—');
  });
  it('仅在对端仍有待评任务且有进度授权时提示下一中心，冻结与撤权后不推断', () => {
    const row: ReviewTask = { ...task, status: 'KEPT', finished: false, peerPending: true };
    expect(display(row, 'finished', access().view)).toBe('待开发中心评分');
    expect(display({ ...row, center: 'DEV', status: 'APPROVED' }, 'finished', access().view)).toBe('待供应链中心评分');
    expect(display({ ...row, peerPending: false }, 'finished', access().view)).toBe('未完成');
    expect(display(row, 'finished', access(['srmReview.peerPending']).view)).toBe('未完成');
  });
});
