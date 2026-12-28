import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getRequest, postRequest, putRequest } from '/@/lib/axios';
import {
  actions,
  allowed,
  adjustmentPending,
  canTransfer,
  canView,
  changes,
  configs,
  cooperationApi,
  labelKey,
  targets,
  pickSources,
  type Kind,
} from '/@/api/business/cooperation/cooperation-api';

const user = vi.hoisted(() => ({
  permissionsReady: true,
  denied: new Set<string>(),
  hasPermission(key: string) {
    return !this.denied.has(key);
  },
  canViewField(resource: string, key: string) {
    return !this.denied.has(resource + '.' + key);
  },
  canEditField(resource: string, key: string) {
    return !this.denied.has(resource + '.' + key);
  },
}));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));
vi.mock('/@/lib/axios', () => ({ getRequest: vi.fn(), postRequest: vi.fn(), putRequest: vi.fn() }));
beforeEach(() => {
  user.permissionsReady = true;
  user.denied.clear();
  vi.clearAllMocks();
});
const kinds = Object.keys(configs) as Kind[];
const row = { id: '9007199254740993123', version: 0, status: 'APPROVED', remark: '不随操作请求发送' };
describe('外协菜单与单据 API', () => {
  it('原单状态按授权显示调整待审，并限制撤销和作废', () => {
    const pending = { ...row, adjustmentStatus: 'PENDING' };
    expect(adjustmentPending('process', pending)).toBe(true);
    expect(allowed('process', pending, 'unapprove')).toBe(false);
    expect(allowed('material', pending, 'void')).toBe(false);
    expect(adjustmentPending('buy', pending)).toBe(false);
    user.denied.add('cooperationProcess.adjustmentStatus');
    expect(adjustmentPending('process', pending)).toBe(false);
  });
  it('16 个入口的字段、菜单、个人列设置分别隔离', () => {
    expect(kinds).toHaveLength(16);
    for (const key of ['resource', 'permission', 'tableId'] as const) expect(new Set(kinds.map((k) => configs[k][key])).size).toBe(16);
    expect(kinds.filter((k) => !configs[k].source)).toEqual(['buy', 'process', 'material']);
    expect(targets('process')).toEqual(['fabricpick', 'accessorypick', 'processin']);
    expect(targets('processin')).toEqual(['processreturn', 'settle']);
    for (const kind of kinds) {
      const { headers, columns, required, source } = configs[kind];
      expect([...headers, ...columns]).toEqual(expect.arrayContaining(required));
      expect(headers.includes('sourceId')).toBe(!!source);
      for (const key of ['status', 'number', 'amount', 'totalQuantity', 'totalAmount', 'createByName', 'updateByName'])
        expect([...headers, ...columns]).not.toContain(key);
    }
    expect(labelKey('employeeId')).toBe('employeeName');
  });
  it.each(pickSources)('%s 退料、核销仅限本类已过账且可见的领料单', (kind) => {
    const posted = { ...row, status: 'POSTED' };
    expect(targets(kind)).toEqual(['refund', 'consume']);
    expect(canTransfer(kind, 'refund', row)).toBe(false);
    expect(canTransfer(kind, 'consume', posted)).toBe(true);
    expect(canTransfer(kind, 'refund', posted)).toBe(true);
    user.denied.add(configs[kind].resource + '.stockId');
    expect(canTransfer(kind, 'refund', posted)).toBe(false);
    expect(canTransfer(kind, 'consume', posted)).toBe(false);
    expect(canTransfer(pickSources.find((entry) => entry !== kind)!, 'consume', posted)).toBe(true);
  });
  it('在外字段不可跨领料来源拼接权限，损耗受限时不透露核销合计', () => {
    user.denied.add('cooperationConsume.lossQuantity');
    expect(canView('consume', 'totalQuantity')).toBe(false);
    expect(canView('refund', 'totalQuantity')).toBe(true);
    for (const kind of pickSources) user.denied.add(configs[kind].resource + (kind === 'fabricpick' ? '.quantity' : '.number'));
    expect(canView('refund', 'sourceLineId')).toBe(false);
    expect(canView('consume', 'materialId')).toBe(false);
  });
  it.each(['processin', 'buyin', 'fabricin', 'accessoryin'] as const)('%s 入库库位独立控制且检查仓库与库位档案', (kind) => {
    expect(configs[kind].columns).toContain('binId');
    expect(canView(kind, 'binId')).toBe(true);
    for (const key of ['basic:location:query', 'basicLocation.name', 'basicLocation.code', configs[kind].resource + '.warehouseId']) {
      user.denied.add(key);
      expect(canView(kind, 'binId')).toBe(false);
      user.denied.clear();
    }
  });
  it.each(kinds)('%s 保留字符串主键、行版本及实际筛选条件', (kind) => {
    const api = cooperationApi(kind),
      path = '/admin/cooperation/' + kind;
    const filter = { keyword: 'Z', startDate: '2026-12-26', pageNum: 2, pageSize: 20, extensionFilter: '{"priority":["0"]}' };
    api.page(filter);
    expect(getRequest).toHaveBeenLastCalledWith(path + '/page', filter);
    api.detail(row.id);
    expect(getRequest).toHaveBeenLastCalledWith(path + '/' + row.id);
    api.history(row.id);
    expect(getRequest).toHaveBeenLastCalledWith(path + '/' + row.id + '/history');
    api.save({});
    expect(postRequest).toHaveBeenLastCalledWith(path, {}, undefined);
    api.save(row);
    expect(putRequest).toHaveBeenLastCalledWith(path, row, undefined);
    for (const key of Object.keys(actions)) {
      api.transition(key, row);
      expect(postRequest).toHaveBeenLastCalledWith(path + '/transitions/' + key, { id: row.id, version: 0 });
    }
  });
  it('生产行按来源和工序过滤，库存批次按仓库与物料过滤', () => {
    cooperationApi('process').options('productionLineId', 'PO', row.id, undefined, undefined, '21');
    expect(getRequest).toHaveBeenLastCalledWith(
      '/admin/cooperation/process/options/productionLineId',
      expect.objectContaining({ parent: row.id, processId: '21' })
    );
    cooperationApi('fabricpick').options('stockId', undefined, undefined, '20', row.id);
    expect(getRequest).toHaveBeenLastCalledWith(
      '/admin/cooperation/fabricpick/options/stockId',
      expect.objectContaining({ warehouseId: '20', materialId: row.id })
    );
  });
  it('按键差异保留零与小数，清空传 null，不带原主键与未授权值', () => {
    expect(
      changes({ id: '123', price: '0', quantity: '0.00000011', remark: '   ', factoryId: '1', extraFee: '22' }, { remark: '旧值', factoryId: '1' }, [
        'price',
        'quantity',
        'remark',
        'factoryId',
      ])
    ).toEqual({ price: '0', quantity: '0.00000011', remark: null });
  });
});
describe('外协权限、记录状态与转单', () => {
  it.each(kinds)('%s 独立审核与过账', (kind) => {
    const draft = { ...row, status: 'DRAFT' },
      posted = { ...row, status: 'POSTED' };
    expect(allowed(kind, draft, 'approve')).toBe(true);
    expect(allowed(kind, draft, 'delete')).toBe(true);
    expect(allowed(kind, row, 'unapprove')).toBe(true);
    expect(allowed(kind, row, 'delete')).toBe(false);
    expect(allowed(kind, row, 'post')).toBe(configs[kind].posting);
    expect(allowed(kind, posted, 'reverse')).toBe(configs[kind].posting);
    expect(allowed(kind, posted, 'void')).toBe(false);
    expect(allowed(kind, { ...draft, version: undefined }, 'approve')).toBe(false);
    user.denied.add(configs[kind].permission + 'approve');
    expect(allowed(kind, draft, 'approve')).toBe(false);
    user.denied.add(configs[kind].resource + '.status');
    expect(allowed(kind, row, 'unapprove')).toBe(false);
  });
  it('转单仅限直接上游，来源状态、查询、目标新增、转单与明细写权缺一不可', () => {
    expect(canTransfer('process', 'processin', row)).toBe(true);
    expect(canTransfer('process', 'settle', row)).toBe(false);
    expect(canTransfer('processin', 'settle', row)).toBe(false);
    expect(canTransfer('processin', 'settle', { ...row, status: 'POSTED' })).toBe(true);
    for (const key of [
      'cooperation:process:query',
      'cooperationProcess.number',
      'cooperationProcess.quantity',
      'cooperation:processin:add',
      'cooperation:processin:transfer',
      'cooperationProcessinCreate.sourceLineId',
      'cooperationProcessin.lines',
    ]) {
      user.denied.add(key);
      expect(canTransfer('process', 'processin', row), key).toBe(false);
      user.denied.clear();
    }
  });
  it('未加载权限、人员姓名与仓库批次依赖不足时拒绝显示', () => {
    user.permissionsReady = false;
    expect(canView('process', 'date')).toBe(false);
    user.permissionsReady = true;
    user.denied.add('systemUser.realName');
    expect(canView('process', 'employeeId')).toBe(false);
    expect(canView('process', 'createByName')).toBe(true);
    user.denied.add('material:item:query');
    expect(canView('fabricpick', 'stockId')).toBe(false);
    expect(canView('accessorypick', 'stockId')).toBe(true);
    user.denied.add('supplyInbound.batch');
    expect(canView('accessorypick', 'stockId')).toBe(false);
  });
  it('BOM 不隐藏行类型后混入成品，金额不透出隐藏的单价或费用', () => {
    user.denied.add('cooperationProcess.lineType');
    expect(canView('process', 'lines')).toBe(false);
    expect(canView('process', 'totalQuantity')).toBe(false);
    user.denied.add('cooperationBuy.extraFee');
    expect(canView('buy', 'totalAmount')).toBe(false);
    user.denied.add('cooperationSettle.price');
    expect(canView('settle', 'totalQuantity')).toBe(true);
    expect(canView('settle', 'amount')).toBe(false);
    expect(canView('settle', 'totalAmount')).toBe(false);
    expect(allowed('settle', row, 'post')).toBe(false);
    expect(allowed('settle', { ...row, status: 'DRAFT' }, 'approve')).toBe(false);
    expect(allowed('settle', { ...row, status: 'POSTED' }, 'reverse')).toBe(false);
  });
  it.each(['styleId', 'po', 'color', 'size'])('外协退货的 %s 逐级复核加工单、入库单和来源行', (field) => {
    expect(canView('processreturn', field)).toBe(true);
    for (const missing of [
      'cooperationProcess.' + field,
      'cooperationProcessin.' + field,
      'cooperationProcessin.sourceLineId',
      'cooperationProcessreturn.sourceLineId',
      'cooperation:process:query',
    ]) {
      user.denied.add(missing);
      expect(canView('processreturn', field), missing).toBe(false);
      expect(canView('settle', field), missing).toBe(missing === 'cooperationProcessreturn.sourceLineId');
      user.denied.clear();
    }
  });
  it.each(['materialId', 'spec'])('物料加工入库的 %s 复核来源明细及来源字段', (field) => {
    expect(canView('fabricin', field)).toBe(true);
    user.denied.add('cooperationMaterial.' + field);
    expect(canView('fabricin', field)).toBe(false);
    expect(canView('accessoryissue', field)).toBe(false);
    user.denied.clear();
    user.denied.add('cooperationFabricin.sourceLineId');
    expect(canView('fabricin', field)).toBe(false);
    expect(canView('accessoryin', field)).toBe(true);
  });
  it('手工单与多级转单的 PO 和规格均受本单款号、物料权限控制', () => {
    user.denied.add('cooperationBuy.styleId');
    expect(canView('buy', 'po')).toBe(false);
    expect(canView('buyreturn', 'po')).toBe(false);
    user.denied.add('cooperationMaterial.materialId');
    expect(canView('material', 'spec')).toBe(false);
    expect(canView('fabricissue', 'spec')).toBe(false);
    expect(canView('process', 'spec')).toBe(true);
    user.denied.add('cooperationFabricpick.materialId');
    expect(canView('fabricpick', 'spec')).toBe(false);
    expect(canView('accessorypick', 'spec')).toBe(true);
  });
});
