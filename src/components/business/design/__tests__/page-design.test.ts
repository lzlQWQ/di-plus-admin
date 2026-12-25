import { describe, expect, it, vi } from 'vitest';
import { changedValues, missingRequired, type Visible } from '../page-design';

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
  const values = { ext_1: ['1', '2'], ext_2: ['编号'], ext_3: ['不可见'] };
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
