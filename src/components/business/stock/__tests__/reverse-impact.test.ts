import { beforeEach, describe, expect, it, vi } from 'vitest';
import { allowed, type DocumentRow, type ReverseImpact } from '/@/api/business/stock/stock-api';
import { impactUnavailable, reverseImpact } from '../reverse-impact';

const acl = vi.hoisted(() => ({ denied: new Set<string>(), get: vi.fn(), post: vi.fn() }));
vi.mock('/@/lib/axios', () => ({ getRequest: acl.get, postRequest: acl.post, putRequest: vi.fn() }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (key: string) => !acl.denied.has(key),
    canViewField: (resource: string, key: string) => !acl.denied.has(resource + '.' + key),
    canEditField: () => false,
  }),
}));

const row: DocumentRow = { id: '9007199254740993', version: 0, status: 'POSTED', manualEditLocked: true };
const impact: ReverseImpact = { id: row.id!, version: 0, lineCount: 2, statusAfter: 'APPROVED', followUp: 'VOID_BEFORE_REOPEN' };
const active = () => true;
describe('库存调拨冲销确认', () => {
  beforeEach(() => {
    acl.get.mockReset();
    acl.post.mockReset();
    acl.denied.clear();
  });

  it('字符串主键、零版本和目标单按原样逐张核对，只读后按各自后续步骤显示', async () => {
    const next = { ...row, id: '2', version: 4 };
    acl.get.mockResolvedValueOnce({ ok: true, data: impact });
    acl.get.mockResolvedValueOnce({ ok: true, data: { ...impact, ...next, statusAfter: 'VOID', followUp: 'DEMAND_RESTORED' } });
    const summary = await reverseImpact([row, next], active);
    expect(acl.get).toHaveBeenNthCalledWith(1, '/admin/stock/transfer/9007199254740993/reverse-impact', { version: 0 });
    expect(acl.get).toHaveBeenNthCalledWith(2, '/admin/stock/transfer/2/reverse-impact', { version: 4 });
    expect(summary).toContain('共 4 行');
    expect(summary).toContain('才能恢复原配货');
    expect(summary).toContain('直接作废');
    expect(summary).not.toContain(row.id);
    expect(acl.post).not.toHaveBeenCalled();
  });

  it.each(['stock:transfer:query', 'stock:transfer:reverse', 'basic:warehouse:query', 'basicWarehouse.name',
    'stockTransfer.warehouseId', 'stockTransfer.targetWarehouseId', 'stockTransfer.status', 'stockTransfer.quantity',
    'stockTransfer.lotId', 'stockTransfer.lines'])('缺少 %s 时不请求', async (permission) => {
    acl.denied.add(permission);
    await expect(reverseImpact([row], active)).rejects.toThrow(impactUnavailable);
    expect(acl.get).not.toHaveBeenCalled();
  });

  it.each([{ id: '7' }, { version: 1 }, { lineCount: 0 }, { lineCount: -1 }, { statusAfter: 'VOID' },
    { followUp: '__proto__' }, { followUp: 'UNKNOWN' }])('拒绝与所选单不符或无效返回 %j', async (bad) => {
    acl.get.mockResolvedValue({ ok: true, data: { ...impact, ...bad } });
    await expect(reverseImpact([row], active)).rejects.toThrow(impactUnavailable);
    expect(acl.post).not.toHaveBeenCalled();
  });

  it('失权、换单或响应失败时丢弃已核对的结果', async () => {
    let same = true;
    acl.get.mockImplementationOnce(async () => {
      same = false;
      return { ok: true, data: impact };
    });
    await expect(reverseImpact([row, { ...row, id: '2' }], () => same)).rejects.toThrow(impactUnavailable);
    expect(acl.get).toHaveBeenCalledTimes(1);
    acl.get.mockResolvedValueOnce({ ok: false, data: impact });
    await expect(reverseImpact([row], active)).rejects.toThrow(impactUnavailable);
    acl.get.mockImplementationOnce(async () => {
      acl.denied.add('stock:transfer:reverse');
      return { ok: true, data: impact };
    });
    await expect(reverseImpact([row], active)).rejects.toThrow(impactUnavailable);
    expect(acl.post).not.toHaveBeenCalled();
  });

  it('保留预留和配货单据的处理历史，未禁删的草稿仍可按原权限操作', () => {
    for (const status of ['DRAFT', 'VOID']) {
      const draft = { ...row, status, manualDeleteLocked: true };
      expect(allowed('transfer', draft, 'delete')).toBe(false);
      expect(allowed('transfer', { ...draft, manualDeleteLocked: false }, 'delete')).toBe(true);
    }
    expect(allowed('transfer', { ...row, status: 'APPROVED' }, 'unapprove')).toBe(false);
  });

  it('拒绝空选择、重复主键、越界数量和负版本', async () => {
    const rows = Array.from({ length: 51 }, (_, i) => ({ ...row, id: String(i + 1) }));
    acl.get.mockResolvedValue({ ok: true, data: impact });
    for (const selected of [[], rows, [row, row], [{ ...row, version: -1 }]]) {
      await expect(reverseImpact(selected, active)).rejects.toThrow(impactUnavailable);
    }
    expect(acl.post).not.toHaveBeenCalled();
  });
});
