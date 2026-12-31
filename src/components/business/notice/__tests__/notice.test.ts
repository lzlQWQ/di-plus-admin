import { beforeEach, describe, it, expect, vi } from 'vitest';
import { useAccess } from '../access';
import { quantityIssue, sumQuantity, changed, fromDemand } from '../lines';
import { noticeApi } from '/@/api/business/notice/notice-api';
import type { Notice } from '/@/api/business/notice/notice-model';

const mocks = vi.hoisted(() => ({ post: vi.fn(), denied: new Set<string>() }));
vi.mock('/@/lib/axios', () => ({ postRequest: mocks.post, putRequest: vi.fn(), getRequest: vi.fn(), getDownload: vi.fn() }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (op: string) => !mocks.denied.has(op),
    canEditField: (resource: string, key: string) => !mocks.denied.has(resource + '.write.' + key),
    canViewField: (resource: string, key: string) => !mocks.denied.has(resource + '.' + key),
  }),
}));
const row: Notice = {
  id: '9007199254740993999',
  version: 0,
  warehouseId: '2',
  sourceId: '3',
  sourceType: 'process',
  status: 'APPROVED',
  lines: [{ demand: '7' }],
};
beforeEach(() => {
  mocks.denied.clear();
  mocks.post.mockReset();
});
describe('领料通知权限与单据状态', () => {
  it('智能调拨仅接受生产订单草稿，按入口、调拨新增权限和仓库开关逐项检查', () => {
    const plan: Notice = { ...row, sourceType: 'plan', status: 'DRAFT' };
    for (const kind of ['fabric', 'accessory'] as const) {
      const { allowed } = useAccess(kind);
      expect(allowed(plan, 'autoAllot')).toBe(true);
      expect(allowed({ ...plan, status: 'APPROVED' }, 'autoAllot')).toBe(false);
      expect(allowed({ ...plan, sourceType: 'process' }, 'autoAllot')).toBe(false);
      expect(allowed({ ...plan, allotNumbers: ['DB-01'] }, 'autoAllot')).toBe(false);
      for (const denied of ['notice:' + kind + ':autoAllot', 'stock:transfer:add', 'basicWarehouse.isAutoAllot', 'stockTransferCreate.write.lotId']) {
        mocks.denied.add(denied);
        expect(allowed(plan, 'autoAllot')).toBe(false);
        mocks.denied.clear();
      }
    }
  });
  it('通知详情按调拨单字段核对关联单号，不要求同时能查领料单', () => {
    const { canViewAllot, view, canViewTarget } = useAccess('fabric');
    for (const permission of ['supply:issue:query', 'cooperation:fabricpick:query', 'cooperation:fabricissue:query']) {
      mocks.denied.add(permission);
    }
    // 其他出库的查询权只允许查看独立领用目标，不能借此获取生产或加工单号。
    expect(canViewTarget('stock')).toBe(true);
    expect(canViewTarget('plan')).toBe(false);
    expect(canViewTarget('process')).toBe(false);
    mocks.denied.add('stock:otherout:query');
    expect(view('targetId')).toBe(false);
    expect(canViewAllot()).toBe(true);
    for (const permission of ['stock:transfer:query', 'stockTransfer.number', 'stockTransfer.status', 'stockTransfer.targetWarehouseId',
      'stockTransfer.warehouseId', 'noticeFabric.allocations', 'noticeFabric.targetId', 'noticeFabric.sourceId', 'noticeFabric.warehouseId']) {
      mocks.denied.add(permission);
      expect(canViewAllot()).toBe(false);
      mocks.denied.delete(permission);
    }
  });
  it('可用量撤权后禁止智能调拨、配库与转单，仍允许取消配库', () => {
    const { allowed } = useAccess('accessory');
    mocks.denied.add('supplyInbound.available');
    expect(allowed({ ...row, sourceType: 'plan', status: 'DRAFT' }, 'autoAllot')).toBe(false);
    expect(allowed(row, 'allocate')).toBe(false);
    expect(allowed({ ...row, status: 'ALLOCATED' }, 'transfer')).toBe(false);
    expect(allowed({ ...row, status: 'ALLOCATED' }, 'release')).toBe(true);
  });
  it('来源用量失效仍可释放整单占用，但撤销仓库或来源权后禁止操作', () => {
    const { allowed } = useAccess('fabric');
    const expired = { ...row, status: 'ALLOCATED', lines: [{ id: '88' }] };
    expect(allowed(expired, 'release')).toBe(true);
    expect(allowed(expired, 'void')).toBe(true);
    expect(allowed(expired, 'transfer')).toBe(false);
    expect(allowed({ ...expired, warehouseId: undefined }, 'release')).toBe(false);
    expect(allowed({ ...expired, sourceId: undefined }, 'void')).toBe(false);
  });
  it('新增填写与修改分离，组权限和物料来源仅影响当前类型', () => {
    const fabric = useAccess('fabric'),
      accessory = useAccess('accessory');
    mocks.denied.add('noticeFabricCreate.write.lines');
    expect(fabric.write('quantity', true)).toBe(false);
    expect(fabric.write('quantity', false)).toBe(true);
    expect(fabric.write('remaining', true)).toBe(false);
    mocks.denied.add('materialItem.code');
    expect(fabric.view('demand')).toBe(false);
    expect(accessory.write('demand', true)).toBe(true);
  });
  it('已审核单据配库需仓库、库存和来源，未配库不能转领料', () => {
    const { allowed } = useAccess('fabric');
    expect(allowed(row, 'allocate')).toBe(true);
    expect(allowed(row, 'transfer')).toBe(false);
    for (const permission of ['supply:inbound:inventory', 'basicWarehouse.name', 'cooperation:process:query', 'notice:fabric:allocate']) {
      mocks.denied.add(permission);
      expect(allowed(row, 'allocate')).toBe(false);
      mocks.denied.clear();
    }
  });
  it('通知制单由领料草稿承接，未授权新增制单字段不得转出', () => {
    const { allowed } = useAccess('fabric');
    const plan: Notice = { ...row, sourceType: 'plan', status: 'ALLOCATED', mpsId: '9007199254740993111' };
    expect(allowed(plan, 'transfer')).toBe(true);
    mocks.denied.add('supplyIssueCreate.write.mpsId');
    expect(allowed(plan, 'transfer')).toBe(false);
    expect(allowed({ ...plan, mpsId: undefined }, 'transfer')).toBe(true);
  });
  it('目标单据权限按来源和物料类型逐一核验', () => {
    const { allowed, canViewTarget } = useAccess('accessory');
    const allocated = { ...row, status: 'ALLOCATED' };
    expect(allowed(allocated, 'transfer')).toBe(true);
    mocks.denied.add('cooperation:accessorypick:add');
    expect(allowed(allocated, 'transfer')).toBe(false);
    expect(allowed({ ...allocated, sourceType: 'material' }, 'transfer')).toBe(true);
    mocks.denied.add('cooperationAccessorypick.number');
    expect(canViewTarget('process')).toBe(false);
    expect(canViewTarget('material')).toBe(true);
    expect(allowed({ ...allocated, status: 'TRANSFERRED' }, 'transfer')).toBe(false);
  });
  it('接口区分自动与手工，非配库动作不能夹带分配行', () => {
    const api = noticeApi('accessory'),
      rows = [{ lineId: '101', lotId: '202', quantity: '0.1' }];
    const body = { id: row.id, version: 0 };
    api.transition('allocate', row);
    api.transition('allocate', row, rows);
    api.transition('transfer', row, rows);
    expect(mocks.post.mock.calls).toEqual([
      ['/admin/notice/accessory/transitions/allocate', body],
      ['/admin/notice/accessory/transitions/allocate', { ...body, allocations: rows }],
      ['/admin/notice/accessory/transitions/transfer', body],
    ]);
  });
});
describe('领料通知明细', () => {
  it('不经浮点比较来源余量或计算合计', () => {
    expect(sumQuantity([{ quantity: '999999999999999.99999999' }, { quantity: '1E-8' }])).toBe('1000000000000000');
    expect(quantityIssue('0.10000001', '0.1')).toBeTruthy();
    expect(quantityIssue('0.000000001')).toBeTruthy();
    expect(quantityIssue('0')).toBeTruthy();
    expect(quantityIssue('0.00000001', '1E-8')).toBeUndefined();
  });
  it('来源字段只带入授权列，写入时不回传只读及未变化字段', () => {
    const line = fromDemand({ value: '11/22/33', label: '用料一', spec: '160cm', color: '无权', remaining: '8.00000000' }, (key) => key !== 'color');
    expect(line).not.toHaveProperty('color');
    expect(changed(line, undefined, ['quantity', 'demand'])).toEqual({ quantity: '8', demand: '11/22/33' });
    expect(changed({ ...line, lineRemark: ' ' }, { quantity: '8.00', lineRemark: '原值' }, ['quantity', 'lineRemark'])).toEqual({ lineRemark: null });
  });
});
