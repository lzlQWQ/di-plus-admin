import { describe, expect, it, vi } from 'vitest';
import { actions, batchProgress, payload, transitions, useDispatchAccess } from '/@/constants/business/dispatch/dispatch-const';
import type { Dispatch } from '/@/api/business/dispatch/dispatch-model';

const blocked = vi.hoisted(() => new Set<string>());
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    hasPermission: (key: string) => !blocked.has(key),
    canViewField: (r: string, k: string) => !blocked.has(r + '.' + k),
    canEditField: (r: string, k: string) => !blocked.has(r + '.' + k + ':edit'),
  }),
}));

const row: Dispatch = { id: '9007199254740999', version: 3, status: 'DRAFT', planQuantity: '20', employeeId: '9007199254740997', remark: '未完' };
describe('派工和交接', () => {
  it('两级审核、交接及冲销仅在合法前置状态出现', () => {
    expect(new Set(Object.values(transitions).flat())).toEqual(new Set(Object.keys(actions)));
    expect(transitions.DRAFT).not.toContain('online');
    expect(transitions.PENDING).toContain('receive');
    expect(transitions.RECEIVED).toEqual(['reverse']);
    expect(transitions.CANCELLED).toHaveLength(0);
  });
  it('只提交改变的授权字段，保留原员工字符串主键及明确清空', () => {
    expect(payload({ ...row, employeeId: '2', remark: '' }, row, undefined, (key) => key !== 'employeeId')).toEqual({
      id: row.id,
      version: 3,
      remark: null,
    });
    expect(payload({ ...row }, undefined, undefined, () => true)).toEqual({ employeeId: row.employeeId, planQuantity: '20', remark: '未完' });
  });
  it('交接和扫码不夹带计划字段', () => {
    const current = { ...row, receiverId: '3', scanCode: '00037', quantity: '7' };
    expect(payload(current, row, 'handover', () => true)).toEqual({ id: row.id, version: 3, receiverId: '3' });
    expect(payload(current, row, 'offline', () => true)).toEqual({ id: row.id, version: 3, scanCode: '00037', quantity: '7' });
  });
  it('缺少动作、来源或字段写入权均隐藏操作', () => {
    const auth = useDispatchAccess();
    const current: Dispatch = { ...row, status: 'OFFLINE' };
    expect(auth.allowed(current, 'handover')).toBe(true);
    for (const key of [
      'dispatch:job:handover',
      'dispatchJob.receiverId:edit',
      'personnelEmployee.name',
      'cuttingPlan.ticketNo',
      'dispatchJob.quantity',
    ]) {
      blocked.add(key);
      expect(auth.allowed(current, 'handover')).toBe(false);
      blocked.clear();
    }
    blocked.add('dispatchJobCreate.employeeId:edit');
    expect(auth.write('employeeId', true)).toBe(false);
    expect(auth.write('employeeId', false)).toBe(true);
    blocked.clear();
  });
  it('只提交本批签收件数，未填件数沿用全部签收', () => {
    const job = { ...row, quantity: '10.000000', receivedQuantity: '4.000000' };
    const batch = batchProgress(job, 'receive');
    expect(batch?.remaining).toBe('6');
    const draft = { ...job, receiptQuantity: '3', repairQuantity: '1' };
    expect(payload(draft, job, 'receive', (key) => key === 'quantity')).toEqual({ id: job.id, version: 3, receiptQuantity: '3' });
    expect(payload({}, job, 'receive', () => true)).toEqual({ id: job.id, version: 3 });
    expect(payload(draft, job, 'receive', () => false)).toEqual({ id: job.id, version: 3 });
    blocked.add('dispatchJob.quantity');
    expect(useDispatchAccess().allowed({ ...job, status: 'PENDING' }, 'reverse')).toBe(false);
    blocked.clear();
  });
  it('分批修复量与原返工数量共用权限，不夹带累计进度', () => {
    const job = { ...row, reworkQuantity: '8', repairedQuantity: '3' };
    expect(batchProgress(job, 'repair')?.remaining).toBe('5');
    expect(payload({ ...job, repairQuantity: '2' }, job, 'repair', (key) => key === 'reworkQuantity')).toEqual({
      id: job.id,
      version: 3,
      repairQuantity: '2',
    });
    blocked.add('dispatchJob.reworkQuantity');
    expect(useDispatchAccess().view('repairedQuantity')).toBe(false);
    blocked.clear();
  });
});
