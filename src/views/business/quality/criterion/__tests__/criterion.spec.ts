import { describe, it, expect } from 'vitest';
import { criterionAccess, changes, issue, levelText, mandatory, previewTree } from '/@/constants/business/quality/criterion/criterion-const';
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
describe('检验整树预览', () => {
  const root: QualityCriterionVO = { id: '9007199254740993', name: '车缝', kind: 'CRAFT', disabledFlag: false, version: 0 };
  const first: QualityCriterionVO = { ...root, id: '2', kind: 'CONTENT', name: '针距', parentId: root.id };
  const second = { ...first, id: '3', name: '走线' };
  const shared: QualityCriterionVO = { ...first, id: '4', kind: 'BAD', name: '跳针', parentId: '2', extraParentIds: ['3'] };
  const page = (...list: QualityCriterionVO[]) => ({ list, total: list.length });
  it('公司分页小于整树上限时继续读取后续页，页间总数变化立即阻止复制', async () => {
    const rows = await previewTree(
      root,
      async (id, pageNum) => (id === root.id ? { list: [pageNum === 1 ? first : second], pageNum, total: 2 } : page(shared)),
      () => true
    );
    expect(rows.map((row) => row.id)).toEqual([root.id, '2', '3', '4']);
    await expect(
      previewTree(
        root,
        async (_, pageNum) => ({ list: [first], pageNum, total: pageNum + 1 }),
        () => true
      )
    ).rejects.toThrow('变化');
  });
  it('两层展开，树内共享不良按主键只计一次', async () => {
    const rows = await previewTree(
      root,
      async (id) => (id === root.id ? page(first, second) : page(shared)),
      () => true
    );
    expect(rows.map((row) => row.id)).toEqual([root.id, '2', '3', '4']);
    expect(rows[3].extraParentIds).toEqual(['3']);
  });
  it('跨树、停用、版本变化、截断或超过上限均不能保存', async () => {
    await expect(
      previewTree(
        root,
        async (id) => (id === root.id ? page(first) : page(shared)),
        () => true
      )
    ).rejects.toThrow('树外');
    await expect(
      previewTree(
        root,
        async () => page({ ...first, disabledFlag: true }),
        () => true
      )
    ).rejects.toThrow('停用');
    await expect(
      previewTree(
        root,
        async (id) => (id === root.id ? page(first, second) : page({ ...shared, version: id === '2' ? 0 : 1 })),
        () => true
      )
    ).rejects.toThrow('变化');
    await expect(
      previewTree(
        root,
        async () => ({ list: [], total: 1 }),
        () => true
      )
    ).rejects.toThrow('变化');
    await expect(
      previewTree(
        root,
        async () => ({ list: [], total: 200 }),
        () => true
      )
    ).rejects.toThrow('200');
  });
  it('异步加载过程中撤权立即停止，读取其他上级需要独立授权', async () => {
    let allowed = true;
    const rows = await previewTree(
      root,
      async () => {
        allowed = false;
        return page(first);
      },
      () => allowed
    );
    expect(rows).toEqual([]);
    const rights = criterionAccess({
      permissionsReady: true,
      hasPermission: () => true,
      canViewField: (_, key) => key !== 'extraParentIds',
      canEditField: () => true,
    });
    expect(rights.treeAllowed('CRAFT')).toBe(false);
    expect(rights.treeAllowed('ITEM')).toBe(false);
    expect(rights.treeAllowed('CATEGORY')).toBe(true);
  });
});
describe('检验参数权限与理化值域', () => {
  it('工艺多上级按集合提交，缺权不提交，移除全部传空数组', () => {
    const source = { kind: 'CONTENT' as const, name: '车缝', parentId: '9', extraParentIds: ['10', '11'] };
    const all = () => true;
    expect(changes({ ...source, extraParentIds: [...source.extraParentIds] }, source, all)).toEqual({});
    expect(changes({ ...source, extraParentIds: [] }, source, all)).toEqual({ extraParentIds: [] });
    expect(changes({ ...source, extraParentIds: [] }, source, (key) => key !== 'extraParentIds')).toEqual({});
    expect(issue({ ...source, parentId: '10' }, source, all, all)).toContain('主上级');
  });
  it('物测界限区分负数、零值和缺省，按原始精度校验，非项目不提交', () => {
    const item = { kind: 'ITEM', name: '缩水率', parentId: '3', physicalType: 'FABRIC', physicalMin: '-2', physicalMax: '0' } as const;
    const allow = () => true;
    expect(issue(item, undefined, allow, allow)).toBeUndefined();
    expect(issue({ ...item, physicalMin: '999999999999.000002', physicalMax: '999999999999.000001' }, undefined, allow, allow)).toContain('高于');
    expect(issue({ ...item, physicalMin: undefined, physicalMax: undefined }, undefined, allow, allow)).toContain('一并');
    expect(changes({ ...item, physicalType: undefined, physicalMin: null, physicalMax: null }, item, allow)).toEqual({
      physicalType: null,
      physicalMin: null,
      physicalMax: null,
    });
    expect(changes({ ...item, kind: 'CRAFT' }, undefined, allow)).toEqual({ kind: 'CRAFT', name: '缩水率' });
    expect(changes(item, undefined, (key) => key !== 'physicalMin')).not.toHaveProperty('physicalMin');
  });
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
