import { describe, expect, it } from 'vitest';
import type { EmployeeSkillLine, EmployeeSkills } from '/@/api/business/personnel/personnel-model';
import { employeeSkillRights, SKILL_LEVELS, levelLabel, skillDocument, skillIssue } from '/@/constants/business/personnel/employee-operation-const';

const owner = '9007199254740993';
function row(): EmployeeSkillLine {
  return { id: '9007199254740995', version: 3, skillOperationId: '9007199254740997', operationName: '示例工序', operationLevel: 0 };
}
function document(): EmployeeSkills {
  return { id: owner, employeeName: '示例员工', version: 4, revision: 0, operationSkills: [row()] };
}
function access(...revoked: string[]) {
  return employeeSkillRights({
    hasPermission: (key) => !revoked.includes(key),
    canViewField: (resource, field) => !revoked.includes(resource + '.' + field),
    canEditField: (resource, field) => !revoked.includes(resource + '.' + field + '.edit'),
  });
}

describe('业务员工工序技能的来源及授权', () => {
  it.each(['personnel:employee:query', 'personnel:employee:skillQuery', 'process:operation:query', 'processOperation.name',
    'personnelEmployee.name', 'personnelEmployee.operationSkills', 'personnelEmployee.operationLevel',
    'personnelEmployee.skillOperationId'])('撤回 %s 后移除读写、候选、导入及导出入口', (key) => {
    expect(Object.values(access(key)).some(Boolean)).toBe(false);
  });
  it('原员工新增权限不控制已保存员工下的分项，维护仍须主档修改', () => {
    expect(Object.values(access('personnel:employee:add')).every(Boolean)).toBe(true);
    expect(access('personnel:employee:update')).toEqual({
      read: true, add: false, update: false, grade: false, remove: false, export: true, upload: false,
    });
  });
  it('工序失去状态授权后不再允许新增或修改，仍可查看和清除旧评定', () => {
    const rights = access('processOperation.checkState');
    expect(rights).toMatchObject({ read: true, add: false, update: false, remove: true, upload: false });
    expect(access('processOperation.status')).toEqual(rights);
  });
  it('审阅分项与增改删独立，导入预览还要修改权', () => {
    expect(access('personnel:employee:skillAdd').add).toBe(false);
    expect(access('personnel:employee:skillDelete').remove).toBe(false);
    expect(access('personnel:employee:skillUpdate')).toMatchObject({ add: true, update: false, remove: true, upload: false });
    expect(access('personnel:employee:import', 'personnel:employee:export')).toMatchObject({ update: true, upload: false, export: false });
  });
  it('动态列可独立修改，失去等级写权不允许通过新增或删除改变评定', () => {
    expect(access('personnelEmployee.operationLevel.edit')).toMatchObject({ add: false, update: true, grade: false, remove: false, upload: true });
    expect(access('personnelEmployee.operationSkills.edit')).toMatchObject({ add: false, update: false, grade: false, remove: false, upload: false });
  });
});

describe('六档评定与明细身份', () => {
  it('A+、A、B、C、D、E 沿用六档，0 为有效评定', () => {
    expect(SKILL_LEVELS.map((entry) => entry.label)).toEqual(['A+ 100', 'A 88', 'B 63', 'C 38', 'D 13', 'E 0']);
    expect(SKILL_LEVELS.map((entry) => entry.value)).toEqual([100, 88, 63, 38, 13, 0]);
    expect(levelLabel(0)).toBe('E 0');
    expect(levelLabel(1)).toBeUndefined();
    expect(levelLabel()).toBeUndefined();
  });
  it('新行必须明确选择工序和等级', () => {
    const add = { skillOperationId: '12', operationLevel: 0 };
    expect(skillIssue(add, undefined, [add])).toBe('');
    expect(skillIssue({}, undefined, [])).toContain('工序');
    expect(skillIssue({ skillOperationId: '12' }, undefined, [])).toContain('等级');
    expect(skillIssue({ ...add, operationLevel: 1 }, undefined, [])).toContain('等级');
    expect(skillIssue({ ...add, id: '9' }, undefined, [])).toContain('变化');
    expect(skillIssue(add, undefined, [add, { ...add }])).toContain('重复');
  });
  it('既有行只按字符串原键、版本和原工序识别', () => {
    const value = row();
    expect(skillIssue(value, { ...value }, [value])).toBe('');
    for (const patch of [{ id: '9007199254740994' }, { version: 2 }, { skillOperationId: '9007199254740996' }]) {
      expect(skillIssue(value, { ...value, ...patch }, [value])).toContain('变化');
    }
    expect(skillDocument(document(), owner)).toBe(true);
    expect(skillDocument(document(), '9007199254740992')).toBe(false);
    expect(skillDocument({ ...document(), operationSkills: [] }, owner)).toBe(true);
  });
  it('拒绝残缺、重复、无权或未知档次的响应', () => {
    const doc = document();
    expect(skillDocument(undefined, owner)).toBe(false);
    expect(skillDocument({ ...doc, version: 0 }, owner)).toBe(false);
    expect(skillDocument({ ...doc, revision: -1 }, owner)).toBe(false);
    expect(skillDocument({ ...doc, operationSkills: [row(), row()] }, owner)).toBe(false);
    expect(skillDocument({ ...doc, operationSkills: [row(), { ...row(), id: '12' }] }, owner)).toBe(false);
    for (const patch of [{ operationLevel: 42 }, { operationName: undefined }, { skillOperationId: undefined }, { version: undefined }]) {
      expect(skillDocument({ ...doc, operationSkills: [{ ...row(), ...patch }] }, owner)).toBe(false);
    }
  });
});
