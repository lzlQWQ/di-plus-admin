import { expect, it } from 'vitest';
import type { Choice, Draft, Plan } from '/@/api/business/workstation/plan/plan-model';
import { access, changes, checkLines, isId, mayRemove, selection } from '../rules';

const initial: Plan = {
  id: '9007199254740997', version: 4, mpsVersion: 8, mpsId: '3', mode: 'PERSON', teamId: '4', status: 'DRAFT',
  remark: '保留', lines: [
    { id: '21', employeeId: '11', employeeIdLabel: '姓名', stepId: '5', stationNo: 'A', lineRemark: '旧值', rowExtensions: { privateValue: ['受限'] } },
    { id: '22', employeeId: '12', stepId: '5' },
  ],
};
function rights(denied: string[]) {
  return access({
    permissionsReady: true,
    hasPermission: (key) => !denied.includes(key),
    canViewField: (resource, key) => !denied.includes(resource + '.' + key),
    canEditField: (resource, key) => !denied.includes(resource + '.' + key + '.edit'),
  });
}

it('人员与机台来源独立，班组或员工归属撤权后不能新建人员方案', () => {
  expect(rights([]).add('PERSON')).toBe(true);
  expect(rights(['personnel:team:query']).add('PERSON')).toBe(false);
  expect(rights(['personnelEmployee.teamId']).add('PERSON')).toBe(false);
  expect(rights(['personnelEmployee.teamId']).add('MACHINE')).toBe(true);
  expect(rights(['workstationEquipment.parentId']).add('MACHINE')).toBe(false);
  expect(rights(['workstationPlanCreate.employeeId.edit']).add('PERSON')).toBe(false);
});

it('版本、状态、新增、复制、修改和借调权逐项核验', () => {
  const approved = { ...initial, status: 'APPROVED' as const };
  expect(rights([]).permitted('approve', initial)).toBe(true);
  expect(rights([]).permitted('copy', initial)).toBe(false);
  expect(rights([]).permitted('approve', approved)).toBe(false);
  expect(rights([]).permitted('unapprove', approved)).toBe(true);
  expect(rights(['workstation:plan:copy']).permitted('copy', approved)).toBe(false);
  expect(rights(['workstation:plan:add']).permitted('copy', approved)).toBe(true);
  expect(rights(['workstation:plan:add', 'workstation:plan:update']).permitted('copy', approved)).toBe(false);
  expect(rights(['workstation:plan:borrow']).write('borrowed', initial)).toBe(false);
  expect(rights(['workstationPlan.status']).permitted('update', initial)).toBe(false);
  expect(rights([]).permitted('void', { ...initial, version: NaN })).toBe(false);
});

it('修改只传明确变化的静态字段，撤行主键显式传递，动态值另由统一组件计算', () => {
  const draft = structuredClone(initial);
  draft.lines![0].stationNo = ' B ';
  draft.lines![0].lineRemark = '';
  draft.lines!.splice(1);
  draft.remark = '不允许修改的值';
  const request = changes(draft, initial, (key) => key !== 'remark' && key !== 'lineRemark', true);
  expect(request).toEqual({ mpsVersion: 8, lines: [{ id: '21', stationNo: 'B' }], removedIds: ['22'] });
  expect(changes(draft, initial, () => false, true)).toEqual({ mpsVersion: 8 });
  expect(changes(draft, initial, () => true, false)).toEqual({ mpsVersion: 8, remark: '不允许修改的值' });
});

it('新分配排除人员标签、关联扩展、审核状态和无关的设备组主键', () => {
  const draft: Draft = { ...initial, groupId: '51', status: 'APPROVED', lines: [
    { employeeId: '20', employeeIdLabel: '姓名', stepId: '5', operationId: '34', borrowed: true, rowExtensions: { privateValue: ['受限'] } },
  ] };
  expect(changes(draft, undefined, () => true, true)).toEqual({
    mode: 'PERSON', mpsId: '3', mpsVersion: 8, teamId: '4', remark: '保留', lines: [{ employeeId: '20', stepId: '5', borrowed: true }],
  });
  expect(checkLines(draft, (key) => key !== 'borrowed')).toBe('复制或添加借调行需要借调及对应字段权限');
});

it('同一步骤允许多人，重复人员、缺少版本、已受限说明和借调撤权分别拒绝', () => {
  expect(checkLines(initial, () => true)).toBe(undefined);
  expect(checkLines({ ...initial, mpsVersion: undefined }, () => true)).toBe('请先选择制单并加载工序');
  expect(checkLines({ ...initial, lines: [initial.lines![0], { stepId: '5', employeeId: '11' }] }, () => true))
    .toBe('同一工序不能重复分配同一员工或机台');
  expect(mayRemove(initial.lines![0], (key) => key !== 'lineRemark', true)).toBe(false);
  expect(mayRemove({ id: '2', borrowed: true }, (key) => key !== 'borrowed', true)).toBe(false);
  expect(mayRemove(initial.lines![0], () => true, true)).toBe(true);
});

it('按员工派工时保持长主键，配套机台必须来自同一真实工序行', () => {
  const person: Choice = { id: '9007199254740999', version: 2, lineId: '7', stepId: '5', label: '人员分配' };
  const machine: Choice = { id: '3', version: 5, lineId: '8', stepId: '5', label: '机台分配' };
  expect(selection(person, machine)).toEqual({ plan: { id: person.id, version: 2 }, lineId: '7', machinePlan: { id: '3', version: 5 }, machineLineId: '8' });
  expect(selection(person, { ...machine, stepId: '6' })).toBe(undefined);
  expect(selection(undefined, machine)).toBe(undefined);
  expect(isId(person.id)).toBe(true);
  expect(isId(Number(person.id))).toBe(false);
});

it('制单、生产来源、款号与任一款类缺失时停止方案查询和两条新增路径', () => {
  for (const key of ['workstation:plan:query', 'workstationPlan.mode', 'workstationPlan.mpsId', 'mps:order:query',
    'mpsOrder.number', 'mpsOrder.status', 'mpsOrder.productionId', 'mpsOrder.lines', 'order:productionorder:query',
    'productionOrder.orderNo', 'productionOrder.status', 'productionOrder.adjustmentStatus', 'productionOrder.lines',
    'productionOrderLine.itemId', 'product:item:query', 'productItem.code']) {
    const control = rights([key]);
    expect(control.can('query')).toBe(false);
    expect(control.detail(initial)).toBe(false);
    expect(control.add('PERSON')).toBe(false);
    expect(control.add('MACHINE')).toBe(false);
  }
  const formal = 'product:item:queryFormalItem', design = 'product:item:queryDesignItem';
  expect(rights([formal]).can('query')).toBe(true);
  expect(rights([design]).can('query')).toBe(true);
  expect(rights([formal, design]).can('query')).toBe(false);
});

it('班组与设备查询分别撤回时仍能按另一种来源筛选和打开方案', () => {
  const machine: Plan = { ...initial, mode: 'MACHINE', groupId: '9', teamId: undefined };
  const denied: string[] = [];
  const control = rights(denied);
  for (const key of ['personnel:team:query', 'personnelTeam.name', 'workstationPlan.teamId']) {
    denied.push(key);
    expect(control.can('query')).toBe(true);
    expect(control.readable('PERSON')).toBe(false);
    expect(control.view('teamId')).toBe(false);
    expect(control.detail(initial)).toBe(false);
    expect(control.detail(machine)).toBe(true);
    expect(control.add('MACHINE')).toBe(true);
    denied.pop();
  }
  for (const key of ['workstation:equipment:query', 'workstationEquipment.name', 'workstationEquipment.status',
    'workstationEquipment.parentId', 'workstationPlan.groupId']) {
    denied.push(key);
    expect(control.can('query')).toBe(true);
    expect(control.view('groupId')).toBe(false);
    expect(control.readable('MACHINE')).toBe(false);
    expect(control.detail(machine)).toBe(false);
    expect(control.detail(initial)).toBe(true);
    expect(control.add('PERSON')).toBe(true);
    denied.pop();
  }
  denied.push('workstationPlan.teamId', 'workstationEquipment.status');
  expect(control.can('query')).toBe(false);
  denied.pop();
  expect(control.readable('MACHINE')).toBe(true);
});

it('表头查看、明细来源与修改权限分开，不能以明细权限推定员工或工序可见', () => {
  const header = rights(['workstationPlan.lines', 'personnel:employee:query']);
  expect(header.can('query')).toBe(true);
  expect(header.detail(initial)).toBe(true);
  expect(header.permitted('update', initial)).toBe(false);
  expect(header.permitted('approve', initial)).toBe(false);
  for (const key of ['workstationPlan.employeeId', 'workstationPlan.borrowed', 'workstationPlan.stepId', 'mpsOrder.steps',
    'mpsOrder.operationId', 'process:operation:query', 'processOperation.name', 'processOperation.status', 'processOperation.checkState',
    'personnel:employee:query', 'personnelEmployee.teamId', 'personnelEmployee.name']) {
    const control = rights([key]);
    expect(control.can('query')).toBe(true);
    expect(control.detail(initial)).toBe(false);
    expect(control.add('PERSON')).toBe(false);
    expect(control.permitted('update', initial)).toBe(false);
    expect(control.permitted('void', initial)).toBe(false);
  }
});
