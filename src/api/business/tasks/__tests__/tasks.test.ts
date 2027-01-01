import { beforeEach, describe, expect, it, vi } from 'vitest';
import { taskApi } from '../tasks-api';
import { commands, taskAccess, taskPatch, actionPatch, batchPatch, activeSource, taskId, messageLink, messageTarget, type Task } from '../tasks-model';
import { COMMON_SELECT_LOADER_MAP } from '/@/components/system/common-select/loaders';

const http = vi.hoisted(() => ({ getRequest: vi.fn(), getDownload: vi.fn(), putRequest: vi.fn(), postRequest: vi.fn(), deleteRequest: vi.fn() }));
vi.mock('/@/lib/axios', () => http);
const id = '9007199254740993123',
  productionId = '9007199254740993124',
  assigneeId = '9007199254740993125';
const row: Task = {
  id,
  version: 2,
  status: 'PENDING',
  number: 'RW001',
  productionId,
  title: '首件',
  assigneeId,
  dueDate: '2026-12-30',
  remark: '原说明',
  mine: true,
  manageable: true,
};
const identity = { id, version: 2 };
const access = (...denied: string[]) =>
  taskAccess({
    id: assigneeId,
    permissionsReady: true,
    hasPermission: (key) => !denied.includes(key),
    canViewField: (resource, key) => !denied.includes(resource + '.' + key),
    canEditField: (resource, key) => !denied.includes(resource + '.' + key + '.edit'),
  });
beforeEach(() => vi.clearAllMocks());
describe('订单任务与原单', () => {
  it('消息只能打开与任务类型匹配的长整型记录', () => {
    expect(messageLink(1, id)).toEqual({ path: '/business/tasks/list', query: { taskId: id } });
    expect(messageLink(0, id)).toBeUndefined();
    for (const bad of ['0', '1e5', '1/../../', 'a', id + '0', [id], 13, null, undefined]) expect(taskId(bad)).toBeUndefined();
  });
  it('消息入口只按站内业务类型跳转，历史通用消息和混入主键的新提示无链接', () => {
    const user = {
      id, permissionsReady: true, hasPermission: () => true, canViewField: () => true, canEditField: () => false,
    };
    expect(messageTarget(user, 1, 1, id)?.to).toEqual({ path: '/business/tasks/list', query: { taskId: id } });
    expect(messageTarget(user, 1, 2)?.to).toEqual({ path: '/business/tasks/list', query: { copies: '1' } });
    expect(messageTarget(user, 1, 3)?.to).toEqual({ path: '/business/progress/list', query: { reminded: '1' } });
    for (const type of [0, 1, 999]) expect(messageTarget(user, 1, type)).toBeUndefined();
    for (const type of [0, 2, 3, 999]) expect(messageTarget(user, 1, type, id)).toBeUndefined();
    for (const type of [2, 3]) {
      expect(messageTarget(user, 2, type)).toBeUndefined();
      expect(messageTarget({ ...user, permissionsReady: false }, 1, type)).toBeUndefined();
    }
  });
  it('抄送收件人无需审核权，采购经办人无需任务查询或催复权，仍须通过原字段及来源检查', () => {
    const target = (type: number, ...denied: string[]) => messageTarget({
      id, permissionsReady: true,
      hasPermission: (p) => !p.endsWith(':approve') && !p.endsWith(':remind') && !denied.includes(p),
      canViewField: (module, key) => !denied.includes(module + '.' + key),
      canEditField: () => false,
    }, 1, type);
    expect(target(2, 'order:purchaseprogress:query')).toBeDefined();
    expect(target(3, 'order:task:query')).toBeDefined();
    for (const denied of ['support:message:query', 'order:task:query', 'order:task:approval', 'tradeApproval.action'])
      expect(target(2, denied)).toBeUndefined();
    for (const denied of ['support:message:query', 'order:purchaseprogress:query', 'purchaseProgress.replyRemindedAt'])
      expect(target(3, denied)).toBeUndefined();
    expect(target(3, 'order:fabricpurchase:query', 'order:accessorypurchase:query')).toBeUndefined();
    expect(target(3, 'material:item:query', 'material:accessory:query')).toBeUndefined();
  });
  it('原单待办只面向有权审核并查看生产订单的用户', () => {
    expect(access().approval()).toBe(true);
    for (const denied of [
      'order:task:query',
      'order:productionorder:query',
      'order:productionorder:approve',
      'productionOrder.status',
      'productionOrder.orderNo',
    ])
      expect(access(denied).approval()).toBe(false);
  });
  it('申购与采购待办逐来源复核查询、审核和字段查看权限', () => {
    expect(access().approvals()).toHaveLength(5);
    expect(access('order:task:query').approvals()).toHaveLength(0);
    expect(
      access('order:productionorder:approve', 'order:fabricpurchase:query', 'accessoryRequisition.orderNo', 'fabricRequisition.status').approvals()
    ).toEqual(['accessoryPurchase']);
  });
  it('批量提交只包含版本、主键和获权的完成说明，拦截同批混入的越权或跨节点任务', () => {
    const first: Task = { ...row, status: 'ACCEPTED', nodeName: '裁剪' };
    const second: Task = { ...first, id: '10', version: 0 };
    const rows = [first, second];
    const tasks = [identity, { id: '10', version: 0 }];
    expect(batchPatch(rows, 'complete', ' 已核实 ', access())).toEqual({ tasks, result: '已核实' });
    expect(batchPatch(rows, 'complete', '已核实', access('orderTask.result.edit'))).toEqual({ tasks });
    expect(batchPatch([first, { ...second, nodeName: '包装' }], 'complete', '', access())).toBeUndefined();
    expect(batchPatch([first, { ...second, mine: false }], 'complete', '', access())).toBeUndefined();
    expect(batchPatch([first, first], 'remind', '', access())).toBeUndefined();
    expect(batchPatch([first, { ...second, manageable: false }], 'remind', '', access())).toBeUndefined();
    expect(
      batchPatch(
        Array.from({ length: 51 }, (_, i) => ({ ...row, id: String(i + 1) })),
        'receive',
        '',
        access()
      )
    ).toBeUndefined();
    for (const [op, path] of [
      ['receive', 'receipts'],
      ['complete', 'completions'],
      ['remind', 'reminders'],
    ] as const) {
      taskApi.batch(op, { tasks });
      expect(http.putRequest).toHaveBeenLastCalledWith('/admin/order/task/batch/' + path, { tasks });
    }
  });
  it('仅已审生产订单可派发，调整中不可选，节点另控明细授权', () => {
    for (const status of ['APPROVED', 'FINANCED']) expect(activeSource({ id, status })).toBe(true);
    expect(activeSource({ id, status: 'APPROVED', adjustmentStatus: 'PENDING' })).toBe(false);
    expect(activeSource({ id, status: 'DRAFT' })).toBe(false);
    for (const denied of ['productionOrder.milestones', 'productionOrderMilestone.nodeName', 'orderTask.milestoneId'])
      expect(access(denied).view('milestoneId')).toBe(false);
  });
  it('新增、指派、责任人和来源字段缺一不可；清除不具备新增权的字段', () => {
    for (const denied of [
      'order:task:assign',
      'order:task:add',
      'orderTaskCreate.assigneeId.edit',
      'orderTask.productionId',
      'orderTask.status',
      'system:user:query',
      'systemUser.realName',
      'productionOrder.adjustmentStatus',
    ])
      expect(access(denied).create()).toBe(false);
    expect(taskPatch({ ...row, milestoneId: '33' }, undefined, access('orderTaskCreate.remark.edit', 'orderTaskCreate.milestoneId.edit'))).toEqual({
      productionId,
      title: row.title,
      assigneeId,
      dueDate: row.dueDate,
    });
  });
  it('普通编辑只保留授权且已变更的业务字段，不夹带改派、只读或撤销字段', () => {
    expect(taskPatch({ ...row, title: ' 首件 ' }, row, access())).toEqual(identity);
    expect(
      taskPatch({ ...row, assigneeId: '1', remark: '', number: 'XX', cancelReason: 'a', title: '改名' }, row, access('orderTask.title.edit'))
    ).toEqual({ ...identity, remark: '' });
    expect(taskPatch({ ...row, title: '改名' }, row, access('order:task:update'))).toBeUndefined();
  });
  it('责任人看不到来源和人员时仍可接收、完成，无法执行管理操作', () => {
    const rights = access('system:user:query', 'order:productionorder:query', 'orderTask.result.edit');
    const mine = { ...row, assigneeId: undefined, productionId: undefined };
    expect(commands.filter((op) => rights.allowed(mine, op))).toEqual(['receive']);
    expect(actionPatch({ ...mine, status: 'ACCEPTED' }, 'complete', { result: '越权' }, rights)).toEqual(identity);
    expect(rights.allowed({ ...mine, mine: false }, 'receive')).toBe(false);
    expect(rights.allowed({ ...mine, status: 'ACCEPTED', mine: false }, 'complete')).toBe(false);
    const cross = { ...row, manageable: false };
    expect(access().edit(cross)).toBe(false);
    expect(commands.filter((op) => access().allowed(cross, op))).toEqual(['receive']);
  });
  it('动作仅发送各自字段和版本，终态不再允许任何操作', () => {
    expect(actionPatch(row, 'assign', { assigneeId }, access())).toBeUndefined();
    expect(actionPatch(row, 'assign', { assigneeId: '2', cancelReason: 'a' }, access())).toEqual({ ...identity, assigneeId: '2' });
    expect(actionPatch(row, 'cancel', { cancelReason: '  ' }, access())).toBeUndefined();
    expect(actionPatch(row, 'cancel', { cancelReason: ' 原单变化 ' }, access())).toEqual({ ...identity, cancelReason: '原单变化' });
    expect(actionPatch(row, 'remind', { result: 'a' }, access())).toEqual(identity);
    for (const op of commands) {
      expect(access('order:task:' + op).allowed({ ...row, status: op === 'complete' ? 'ACCEPTED' : 'PENDING' }, op)).toBe(false);
      expect(access().allowed({ ...row, status: 'COMPLETED' }, op)).toBe(false);
      expect(access().allowed({ ...row, status: 'CANCELLED' }, op)).toBe(false);
    }
  });
  it('来源选择用关键字检索，已选项不在首屏时按主键复核', async () => {
    http.getRequest.mockResolvedValueOnce({ data: [{ id: '2', orderNo: 'MO2' }] }).mockResolvedValueOnce({ data: [{ id, orderNo: 'MO1' }] });
    expect(await COMMON_SELECT_LOADER_MAP.taskProduction({ keyword: 'MO2', selectedId: id })).toEqual([
      { label: 'MO2', value: '2' },
      { label: 'MO1', value: id },
    ]);
    expect(http.getRequest).toHaveBeenLastCalledWith('/admin/order/task/options', { id, keyword: undefined });
  });
  it('分页与导出使用相同条件，变更请求分别使用独立方法和路径', () => {
    const query = { pageNum: 1, pageSize: 20, mine: true, overdue: true, productionId };
    taskApi.page(query);
    taskApi.exportExcel(query);
    expect(http.getRequest).toHaveBeenCalledWith('/admin/order/task/page', query);
    expect(http.getDownload).toHaveBeenCalledWith('/admin/order/task/exports', query);
    taskApi.detail(id);
    taskApi.history(id);
    expect(http.getRequest).toHaveBeenCalledWith('/admin/order/task/' + id);
    expect(http.getRequest).toHaveBeenCalledWith('/admin/order/task/' + id + '/history');
    taskApi.save({ productionId });
    taskApi.save(identity);
    expect(http.postRequest).toHaveBeenCalledWith('/admin/order/task', { productionId }, undefined);
    expect(http.putRequest).toHaveBeenCalledWith('/admin/order/task', identity, undefined);
    for (const op of commands) taskApi.action(op, identity);
    for (const path of ['assignments', 'receipts', 'completions', 'cancellations', 'reminders'])
      expect(http.putRequest).toHaveBeenCalledWith('/admin/order/task/' + path, identity);
  });
});
