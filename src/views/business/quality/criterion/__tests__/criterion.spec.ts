import { describe, it, expect } from 'vitest';
import { criterionAccess, changes, issue, levelText, mandatory } from '/@/constants/business/quality/criterion/criterion-const';
import type { QualityCriterionVO } from '/@/api/business/quality/criterion/criterion-model';
import { levelChoices, testVerdict } from '/@/api/business/supply/quality-lines';

const level = (name: string, accepted: boolean): QualityCriterionVO => ({
  id: '101',
  version: 0,
  kind: 'LEVEL',
  name,
  accepted,
  disabledFlag: false,
});
describe('检验参数权限与理化值域', () => {
  it('名称撤权后，上级字段和状态入口也不可用', () => {
    const rights = criterionAccess({
      permissionsReady: true,
      hasPermission: () => true,
      canViewField: (_, key) => key !== 'name',
      canEditField: () => true,
    });
    expect(rights.view('parentId')).toBe(false);
    expect(rights.write('parentId', true)).toBe(false);
    expect(rights.statusAllowed(level('A', true))).toBe(false);
  });
  it('新增和修改使用独立资源，已有类型不得编辑', () => {
    const rights = criterionAccess({
      permissionsReady: true,
      hasPermission: () => true,
      canViewField: () => true,
      canEditField: (resource) => resource === 'qualityCriterionCreate',
    });
    expect(rights.write('kind', true)).toBe(true);
    expect(rights.write('name', false)).toBe(false);
    expect(mandatory('BAD')).toContain('parentId');
    expect(mandatory('CRAFT')).not.toContain('parentId');
  });
  it('只提交授权差异，支持清空、零和否', () => {
    expect(
      changes(
        { name: '隐去', kind: 'LEVEL', remark: '  ', sortOrder: 0, accepted: false },
        { kind: 'LEVEL', remark: '备注', sortOrder: 2, accepted: true },
        (key) => key !== 'name'
      )
    ).toEqual({ remark: null, sortOrder: 0, accepted: false });
    expect(changes({ kind: 'CRAFT', name: ' 工艺 ', parentId: '5', accepted: true }, undefined, () => true)).toEqual({ name: '工艺', kind: 'CRAFT' });
  });
  it('级别拒绝逗号与无上级项目', () => {
    expect(
      issue(
        { kind: 'LEVEL', name: '甲，乙', parentId: '3' },
        undefined,
        () => true,
        () => true
      )
    ).toContain('逗号');
    expect(
      issue(
        { kind: 'ITEM', name: '项目' },
        undefined,
        () => true,
        () => true
      )
    ).toContain('所属上级');
  });
  it('级别带入后，实测行按已有理化规则判定', () => {
    const values = levelText([level('甲', true), level('乙', false)]);
    expect(levelChoices(values?.levelValues)).toEqual(['甲', '乙']);
    expect(testVerdict({ ...values, levelActual: '甲' })).toBe('合格');
    expect(testVerdict({ ...values, levelActual: '乙' })).toBe('不合格');
  });
  it('无值域保持数值项目，停用、未设置合格级别或无权级别不能带入', () => {
    expect(levelText([])).toEqual({});
    expect(levelText([level('A', false)])).toBeUndefined();
    expect(levelText([{ ...level('A', true), disabledFlag: true }])).toBeUndefined();
    expect(levelText([{ ...level('A', true), accepted: undefined }])).toBeUndefined();
  });
});
