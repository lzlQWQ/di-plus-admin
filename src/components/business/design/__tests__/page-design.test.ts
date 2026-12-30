import { describe, expect, it, vi } from 'vitest';
import { activePreset, changedValues, extensionLabel, fieldIssue, filterValues, missingRequired, reconcileDraft, type Visible } from '../page-design';

vi.mock('/@/lib/axios', () => ({}));
vi.mock('/@/store/modules/system/user', () => ({}));
vi.mock('/@/lib/session-response', () => ({}));

describe('动态字段增量提交', () => {
  const fields: Visible[] = [
    {
      field: { code: 'ext_1', name: 'IP', kind: 'MULTI', dictionary: 'ip', active: true, anchor: 'name', inList: true, searchable: true },
      create: true,
      edit: false,
      options: [],
    },
    {
      field: { code: 'ext_2', name: '代号', kind: 'TEXT', active: true, anchor: 'name', inList: true, searchable: true },
      create: false,
      edit: true,
      options: [],
    },
  ];
  it('默认条件与固定栏均排除无权列、失效人员，保留本人和精确的长主键', () => {
    const id='9223372036854775800';
    const person:Visible={...fields[0],field:{...fields[0].field,kind:'USERS',dictionary:undefined},options:[{id,code:'测试',label:'测试'}]};
    const hidden={pins:['ext_1','ext_3'],values:{ext_1:[id,'3'],ext_3:['3']}};
    expect(activePreset(hidden,[person])).toEqual({pins:['ext_1'],values:{},base:{}});
    expect(activePreset(hidden,[]).pins).toEqual([]);
    expect(activePreset({pins:[],values:{ext_1:['@me',id]}},[person]).values.ext_1).toEqual(['@me',id]);
  });
  it('多人单元只要有一项不可见就不回显、不复制、不提交旧选择或部分清空，保留其他字段修改', () => {
    const staff: Visible = { ...fields[0], edit: true, field: { ...fields[0].field, kind: 'USERS', dictionary: undefined },
      options: [{ id: '1', label: '甲', code: '甲' }, { id: '2', label: '乙', code: '乙' }] };
    const reduced = { ...staff, options: staff.options.slice(0, 1) };
    const mixed = { ext_1: ['2', '1'], ext_2: ['草稿'] };
    expect(extensionLabel(staff, mixed)).toBe('乙、甲');
    expect(extensionLabel(reduced, mixed)).toBe('');
    expect(extensionLabel({ ...staff, options: [...reduced.options, { id: '2', label: ' ', code: '乙' }] }, mixed)).toBe('');
    expect(changedValues([reduced], mixed, {}, true)).toEqual({});
    expect(changedValues([reduced], mixed, mixed, false)).toEqual({});
    expect(changedValues([reduced], { ext_1: [] }, mixed, false)).toEqual({ ext_1: [] });
    expect(changedValues([reduced], { ext_1: ['1'] }, mixed, false)).toEqual({ ext_1: ['1'] });
    expect(changedValues([reduced], { ext_1: ['2'] }, mixed, false)).toEqual({});
    expect(changedValues([staff], { ext_1: [] }, mixed, false)).toEqual({ ext_1: [] });
    expect(fieldIssue([reduced], mixed, {}, true)?.message).toContain('人员范围');
    expect(fieldIssue([reduced], mixed, mixed, false)).toBeUndefined();
    expect(fieldIssue([reduced], { ext_1: ['1'] }, mixed, false)).toBeUndefined();
    expect(fieldIssue([reduced], { ext_1: [] }, mixed, false)).toBeUndefined();
    expect(fieldIssue([reduced], { ext_1: ['2'] }, mixed, false)?.message).toContain('人员范围');
    const requiredReduced = { ...reduced, field: { ...reduced.field, required: true } };
    expect(fieldIssue([requiredReduced], { ext_1: [] }, mixed, false)?.message).toContain('请填写');
    expect(filterValues([reduced], mixed)).toEqual({});
    expect(filterValues([reduced], { ext_1: ['@me', '1'] })).toEqual({ ext_1: ['@me', '1'] });
    const draft = reconcileDraft([staff, fields[1]], [reduced, fields[1]], mixed, { ext_1: ['1'] }, false, true);
    expect(draft).toEqual({ values: { ext_1: ['1'], ext_2: ['草稿'] }, initial: { ext_1: ['1'] }, count: 1, discarded: 1 });
    expect(mixed.ext_1).toEqual(['2', '1']);
  });
  it('人员失权改动被丢弃时仍计入 discarded，旧选项缺姓名或旧基线先收窄均不漏计，未改旧值不误报', () => {
    const staff: Visible = { ...fields[0], edit: true, field: { ...fields[0].field, kind: 'USERS', dictionary: undefined },
      options: [{ id: '91', label: '甲', code: '甲' }, { id: '92', label: '乙', code: '乙' }] };
    const noLabel = { ...staff, options: staff.options.map(({ id }) => ({ id, label: '', code: id })) };
    const reduced = { ...staff, options: staff.options.slice(0, 1) };
    expect(changedValues([noLabel], { ext_1: ['91', '92'] }, {}, true)).toEqual({});
    expect(reconcileDraft([noLabel], [reduced], { ext_1: ['91', '92'] }, {}, true, true)).toEqual({
      initial: {}, values: {}, count: 0, discarded: 1,
    });
    expect(reconcileDraft([staff], [reduced], { ext_1: ['91', '92'] }, { ext_1: ['92'] }, false, true)).toEqual({
      initial: {}, values: {}, count: 0, discarded: 1,
    });
    expect(reconcileDraft([staff], [reduced], { ext_1: ['92'] }, { ext_1: ['92'] }, false, true)).toEqual({
      initial: {}, values: {}, count: 0, discarded: 0,
    });
  });
  const values = { ext_1: ['1', '2'], ext_2: ['编号'], ext_3: ['不可见'] };
  it('筛选按当前可查字段重建，排除停用、撤权和已关闭筛选的旧条件', () => {
    expect(filterValues(fields, values)).toEqual({ ext_1: ['1', '2'], ext_2: ['编号'] });
    const disabled = fields.map(({ field, ...rest }, index) => ({
      ...rest, field: { ...field, active: index === 0, searchable: index === 1 },
    }));
    expect(filterValues(disabled, values)).toEqual({});
    expect(activePreset({ pins: Object.keys(values), values }, disabled)).toEqual({ pins: [], values: {}, base: {} });
  });
  it('空格不形成筛选条件，保留零、小数和原始草稿', () => {
    const draft = { ext_1: [], ext_2: [' 　'] };
    expect(filterValues(fields, draft)).toEqual({});
    for (const val of ['0', '0.000000000001', '款 A']) {
      draft.ext_2 = [' ' + val + ' '];
      expect(filterValues(fields, draft)).toEqual({ ext_2: [val] });
      expect(draft.ext_2).toEqual([' ' + val + ' ']);
    }
  });
  it('页面必填与后端开关独立，新增和修改按对应写权判断', () => {
    const required = fields.map(f => ({ ...f, field: { ...f.field, required: true, serverValidate: false } }));
    expect(missingRequired(required, {}, {}, true)).toBe(required[0]);
    expect(missingRequired(required, { ext_1: ['0'] }, {}, true)).toBeUndefined();
    expect(missingRequired(required, { ext_1: [], ext_2: [] }, {}, false)).toBeUndefined();
    expect(missingRequired(required, { ext_1: [] }, values, false)).toBeUndefined();
    expect(missingRequired(required, { ext_2: ['  '] }, values, false)).toBe(required[1]);
    expect(missingRequired(required, { ext_2: [] }, values, false)).toBe(required[1]);
    expect(missingRequired(required, { ext_2: ['0'] }, values, false)).toBeUndefined();
  });
  it('复制新增只能带入有新增填写权限的字段', () => {
    expect(changedValues(fields, values, {}, true)).toEqual({ ext_1: ['1', '2'] });
  });
  it('未加载的字段不会清空，显式清空要提交空数组', () => {
    expect(changedValues(fields, {}, values, false)).toEqual({});
    expect(changedValues(fields, { ext_2: [] }, values, false)).toEqual({ ext_2: [] });
  });
  it('修改忽略不可见、未改及仅可新增的字段', () => {
    expect(changedValues(fields, values, {}, false)).toEqual({ ext_2: ['编号'] });
    expect(changedValues(fields, values, values, false)).toEqual({});
  });
});
