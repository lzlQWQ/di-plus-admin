import { describe, expect, it } from 'vitest';
import type { MaterialProcess, ProcessOption, ProcessRow } from '/@/api/business/material/process/process-model';
import { access, changeKind, changes, display, displayRow, rowProblem, setReference, transferInput, validOwner } from '../rules';

const user = (deny: string[] = []) => ({
  permissionsReady: true,
  hasPermission: (key: string) => !deny.includes(key),
  canViewField: (scope: string, key: string) => !deny.includes(scope + '/' + key),
  canEditField: (scope: string, key: string) => !deny.includes(scope + ':' + key),
});
const owner: MaterialProcess = {
  id: '10', version: 4, ownerKind: 'DEVELOPMENT', ownerId: '9007199254740997', ownerVersion: 3, status: 'DRAFT',
  ownerLabel: 'MD001 · 平纹', steps: [{ id: '17', operationId: '21', operationLabel: 'GX1 · 漂白', inputType: 1 }],
};
const fabric: ProcessOption = { value: '9007199254740998', version: 6, active: true, label: 'WL2 · 平纹' };
const target: MaterialProcess = { id: '13', version: 7, ownerKind: 'FABRIC', ownerId: fabric.value, ownerVersion: 6, status: 'DRAFT' };
const approved: MaterialProcess = { ...owner, status: 'APPROVED' };
const line = (stepId: string, ratio: string): ProcessRow => ({ stepId, materialKind: 'FABRIC', materialId: '24', ratio });

describe('面料加工工序', () => {
  it('原档不可只靠同名或裸主键展示，来源撤权后查询及写入一并关闭', () => {
    expect(validOwner(owner, 'DEVELOPMENT')).toBe(true);
    expect(validOwner(owner, 'FABRIC')).toBe(false);
    expect(validOwner({ ...owner, ownerLabel: owner.ownerId }, 'DEVELOPMENT')).toBe(false);
    expect(display({ ...owner, ownerLabel: undefined }, 'ownerId')).toBe('—');
    expect(displayRow({ operationId: '21', operationLabel: '21' }, 'operationId')).toBe('—');
    const rights = access(user(['materialDevelopment/name']));
    expect(rights.relation('DEVELOPMENT')).toBe(false);
    expect(rights.permitted('update', owner)).toBe(false);
  });
  it('工序审核后只允许撤审，缺少正式面料修改权不能同步', () => {
    const all = access(user());
    expect(all.permitted('approve', owner)).toBe(true);
    expect(all.permitted('delete', approved)).toBe(false);
    expect(all.permitted('unapprove', approved)).toBe(true);
    expect(all.permitted('transfer', approved)).toBe(true);
    expect(access(user(['material:item:update'])).permitted('transfer', approved)).toBe(false);
  });
  it('保留主键字符串、来源与目标原版本，拒绝覆盖审核单、错误面料及已变化版本', () => {
    expect(transferInput(approved, fabric, target)).toEqual({
      id: '10', version: 4, ownerVersion: 3, fabricId: '9007199254740998', fabricVersion: 6,
      replace: true, targetId: '13', targetVersion: 7,
    });
    expect(transferInput(owner, fabric)).toBeUndefined();
    expect(transferInput(approved, fabric, { ...target, status: 'APPROVED' })).toBeUndefined();
    expect(transferInput(approved, fabric, { ...target, ownerId: '123' })).toBeUndefined();
    expect(transferInput(approved, { ...fabric, version: 7 }, target)).toBeUndefined();
    expect(transferInput(approved, { ...fabric, active: false })).toBeUndefined();
    expect(transferInput(approved, fabric)?.replace).toBe(false);
  });
  it('同号跨业务变更必须先清空旧关联，改回相同数字仍提交原始新类型和真实主键', () => {
    const before = { id: '8', materialKind: 'FABRIC', materialId: '31', materialLabel: 'WL001 · 红' };
    const row = { ...before };
    changeKind(row, 'materialKind', 'ACCESSORY');
    expect(row.materialId).toBeUndefined();
    expect(row.materialLabel).toBeUndefined();
    setReference(row, 'materialId', '31', 'FL001 · 红');
    const result = changes({ materials: [row] }, { ...owner, materials: [before] }, false, () => true, () => true, () => false);
    expect(result).toEqual({ materials: [{ id: '8', materialKind: 'ACCESSORY', materialId: '31' }] });
  });
  it('已有行仅提交受权变化，分开提交新增、显式删除及动态变更且不带展示标签', () => {
    const before = { ...owner, materials: [{ id: '8', quantity: '4' }, { id: '9', quantity: '2' }] };
    const draft = { ...before, remark: '不允许修改', materials: [
      { id: '8', quantity: '5', rowExtensions: { shade: ['red'] } },
      { stepId: '17', materialKind: 'ACCESSORY', materialId: '22', materialLabel: 'FL2 · 衬布', ratio: '100' },
    ] };
    const result = changes(draft, before, false, () => true, (_g, key) => key !== 'quantity', (_g, row, _old, target) => {
      if (!row.rowExtensions) return false;
      target.rowExtensions = row.rowExtensions;
      return true;
    });
    expect(result).toEqual({
      materials: [{ id: '8', rowExtensions: { shade: ['red'] } }], deletedMaterials: ['9'],
      newMaterials: [{ stepId: '17', materialKind: 'ACCESSORY', materialId: '22', ratio: '100' }],
    });
    expect(changes({ ...owner, steps: [] }, owner, false, () => false, () => false, () => false)).toEqual({});
  });
  it('同名工序逐行核对比例，允许六位小数精确相加，不能跨工序抵消', () => {
    const steps = [owner.steps![0], { ...owner.steps![0], id: '18' }];
    expect(rowProblem({ steps, materials: [line('17', '33.333333'), line('17', '66.666667')] }, () => true)).toBeUndefined();
    expect(rowProblem({ steps, materials: [line('17', '80'), line('18', '20')] }, () => true)).toContain('100%');
    expect(rowProblem({ steps, materials: [line('17', '99.999999')] }, () => true)).toContain('100%');
    expect(rowProblem({ steps, materials: [line('19', '100')] }, () => true)).toContain('所属工序');
    expect(rowProblem({ steps, materials: [line('17', '99.9999999')] }, () => true)).toContain('6 位');
  });
  it('按量录入、工艺重复与受限列分别处理', () => {
    const steps = [{ id: '17', operationId: '21', inputType: 2 }];
    expect(rowProblem({ steps, materials: [line('17', '100')] }, () => true)).toContain('用量');
    expect(rowProblem({ steps, materials: [line('17', '100')] }, (key) => key !== 'quantity')).toBeUndefined();
    expect(rowProblem({ steps, crafts: [{ stepId: '17', craft: '定型' }, { stepId: '17', craft: ' 定型 ' }] }, () => true)).toContain('重复');
  });
  it('不同组和来源授权不能混用，关联字段撤权时禁用类型切换和新增', () => {
    const rights = access(user(['materialProcessCreate:materialId', 'materialProcess:crafts', 'partner:supplier:detail']));
    expect(rights.append('materials')).toBe(false);
    expect(rights.append('steps')).toBe(true);
    expect(rights.groupWrite('crafts')).toBe(false);
    expect(rights.source('SUPPLIER')).toBe(false);
    expect(rights.source('FACTORY')).toBe(true);
    expect(rights.cell('materials', 'materialKind', {})).toBe(false);
  });
});
