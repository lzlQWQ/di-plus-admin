import { describe, expect, it } from 'vitest';
import { computed, effectScope, ref, shallowRef } from 'vue';
import { bindExtraColumns, designColumns, extraColumns, permittedColumns, rememberDefaults } from '../company-order';
import { useReferenceTable } from '../reference-table';

const fixed = [{ title: '尺码', dataIndex: 'size', personalOrder: true }, { title: '名称', dataIndex: 'name', personalOrder: true }];
const key = 'reference.size.productSize.ext_14';
const standard = {
  title: '尺码·测试', dataIndex: key, reference: true, width: 175, configurable: false,
  companyDisplay: () => '来源值', headerValue: () => '来源值',
};
const local = { title: '本单·测试', dataIndex: 'ext_1', width: 120 };

describe('主列表个人引用列', () => {
  it('个人隐藏全部锚列仅留引用列时不自动恢复固定列，仍能从设置找回原列', () => {
    const input = rememberDefaults([] as typeof fixed, fixed, [
      { columnKey: 'size', sort: 1, showFlag: false },
      { columnKey: 'name', sort: 2, showFlag: false },
      { columnKey: key, sort: 3, showFlag: true },
    ]);
    const result = permittedColumns(input, () => true, { fallback: () => [...fixed] });
    expect(result).toBe(input);
    expect(result).toEqual([]);
    expect(designColumns(result)).toEqual(fixed);
  });

  it('多个来源在同一个表实例独立解绑，列键去重，切换数组和清理不会误删其他配置', () => {
    const columns = ref([...fixed]);
    const company = effectScope();
    const first = effectScope();
    const second = effectScope();
    const read = computed(() => extraColumns(columns.value));
    expect(read.value).toEqual([]);
    company.run(() => bindExtraColumns(() => columns.value, () => [local]));
    first.run(() => bindExtraColumns(() => columns.value, () => [local, standard]));
    second.run(() => bindExtraColumns(() => columns.value, () => [standard]));
    expect(read.value).toEqual([local, standard]);
    first.stop();
    expect(read.value).toEqual([local, standard]);
    const previous = columns.value;
    columns.value = [];
    expect(extraColumns(previous)).toEqual([]);
    expect(read.value).toEqual([local, standard]);
    company.stop();
    expect(read.value).toEqual([standard]);
    second.stop();
    expect(read.value).toEqual([]);
  });

  it('公司和个人设置都就绪才启用，固定列收权、隐藏与切换表格立即移除引用', () => {
    const scope = effectScope();
    const base = ref([...fixed]);
    const company = ref({ arranged: [...fixed], referencesReady: false });
    const table: ReturnType<typeof useReferenceTable> = scope.run(() => useReferenceTable(() => base.value, () => company.value, () => [
      ...company.value.arranged, ...(table.visible('size') ? [standard] : []),
    ]))!;
    expect(table.visible('size')).toBe(false);
    company.value.referencesReady = true;
    expect(table.visible('size')).toBe(false);
    table.changed([]);
    expect(table.visible('size')).toBe(true);
    expect(extraColumns(base.value)).toEqual([{ title: standard.title, dataIndex: key, width: 175 }]);
    company.value.arranged = fixed.slice(1);
    expect(table.visible('size')).toBe(false);
    expect(table.visible('size', 'name')).toBe(true);
    expect(extraColumns(base.value)).toEqual([]);
    company.value.arranged = [...fixed];
    table.changed([{ columnKey: 'size', showFlag: false, sort: 1 }]);
    expect(table.visible('size')).toBe(false);
    table.changed([]);
    base.value = fixed.slice(1);
    expect(table.visible('size')).toBe(false);
    base.value = [...fixed];
    expect(table.visible('size')).toBe(true);
    table.changed(undefined);
    expect(table.visible('size')).toBe(false);
    expect(extraColumns(base.value)).toEqual([]);
    scope.stop();
  });

  it('隐藏、恢复、排序和宽度只作用于当前授权列，列设置没有原单值和回调', () => {
    const scope = effectScope();
    const base = shallowRef([...fixed]);
    const allowed = ref(true);
    const table = scope.run(() => {
      bindExtraColumns(() => base.value, () => [local]);
      return useReferenceTable(() => base.value, () => undefined,
        () => [...base.value, ...(allowed.value ? [standard, { ...standard }, { ...standard, dataIndex: 'size' }] : [])],
        () => false);
    })!;
    const prefs = [
      { columnKey: key, showFlag: true, sort: 1, width: 219 },
      { columnKey: 'name', showFlag: true, sort: 2 },
      { columnKey: 'size', showFlag: true, sort: 3 },
      { columnKey: 'revoked', showFlag: true, sort: 4 },
    ];
    expect(table.columns.value).toEqual(fixed);
    table.changed(prefs);
    expect(table.columns.value.map(c => c.dataIndex)).toEqual([key, 'name', 'size']);
    expect(table.columns.value[0]).toMatchObject({ width: 219, companyDisplay: standard.companyDisplay });
    table.changed([{ ...prefs[0], showFlag: false }]);
    expect(table.columns.value).toEqual(fixed);
    expect(extraColumns(base.value)).toEqual([local, { title: standard.title, dataIndex: key, width: 175 }]);
    table.changed([]);
    expect(table.columns.value).toEqual([...fixed, standard]);
    allowed.value = false;
    expect(table.columns.value).toEqual(fixed);
    expect(extraColumns(base.value)).toEqual([local]);
    base.value = rememberDefaults([], fixed);
    expect(designColumns(table.columns.value)).toEqual(fixed);
    scope.stop();
  });
});
