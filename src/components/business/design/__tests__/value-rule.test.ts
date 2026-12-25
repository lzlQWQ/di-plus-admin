import { describe, expect, it, vi } from 'vitest';
import { configurationError, violation, mainViolation, type FieldRule } from '../value-rule';
import { fieldIssue, type Visible } from '../page-design';
vi.mock('/@/lib/axios', () => ({}));
vi.mock('/@/store/modules/system/user', () => ({}));
vi.mock('/@/lib/session-response', () => ({}));

describe('页面设计附加校验', () => {
  const code: FieldRule = { kind: 'TEXT', pattern: '[A-Z]{2}-[0-9]{4}', message: '请检查款号', serverValidate: false };
  it('正则匹配整串，关闭后端时网页仍校验，保留空值及未变化的旧值', () => {
    expect(configurationError(code)).toBeUndefined();
    expect(violation(code, 'KH-0023')).toBeUndefined();
    expect(violation(code, ' KH-0023X')).toBe('请检查款号');
    expect(violation(code, 'old', 'old')).toBeUndefined();
    expect(violation(code, [])).toBeUndefined();
    expect(violation({ kind: 'TEXT', max: '1' }, '🧵')).toBeUndefined();
  });
  it('十进制不丢精度，忽略小数尾零', () => {
    const value: FieldRule = { kind: 'NUMBER', min: '-1', max: '99999999999999999999.01', scale: 2 };
    expect(violation(value, '-1.0000')).toBeUndefined();
    expect(violation(value, value.max)).toBeUndefined();
    expect(violation(value, '99999999999999999999.02')).toContain('不能大于');
    expect(violation(value, '0.001')).toContain('小数');
    expect(violation(value, '0.001', '0.0010')).toBeUndefined();
    expect(violation({ kind: 'NUMBER', scale: 0 }, '0.1')).toContain('小数');
  });
  it('检查日期、去重多选数量及发布配置', () => {
    expect(configurationError({ kind: 'TEXT', pattern: '(?=x)' })).toBeTruthy();
    expect(configurationError({ kind: 'NUMBER', min: '3', max: '2' })).toBeTruthy();
    expect(configurationError({ kind: 'NUMBER', min: '1.01', max: '1.09', scale: 0 })).toBeTruthy();
    expect(configurationError({ kind: 'MULTI', max: '0' })).toBeTruthy();
    expect(configurationError({ kind: 'DATE', min: '2025-02-29' })).toBeTruthy();
    expect(violation({ kind: 'DATE', max: '2024-02-29' }, '2024-03-01')).toContain('日期');
    expect(violation({ kind: 'MULTI', min: '2' }, ['1', '1'])).toContain('选项');
  });
  it('区分新增和编辑，无权字段跳过，支持主字段和动态列', () => {
    const f: Visible = {
      field: { code: 'ext_1', kind: 'TEXT', active: true, inList: true, searchable: true, anchor: 'rows.colors', name: '批次', rule: code },
      edit: true,
      create: false,
      options: [],
    };
    const value = { ext_1: ['bad'] };
    expect(fieldIssue([f], value, {}, true)).toBeUndefined();
    expect(fieldIssue([f], value, {}, false)?.message).toContain('请检查款号');
    expect(fieldIssue([f], value, value, false)).toBeUndefined();
    const appearance = { order: [], hidden: [], buttons: [], formHidden: [], valueRules: { designNo: code } };
    expect(mainViolation(appearance, { designNo: 'bad' }, null, () => false)).toBeUndefined();
    expect(mainViolation(appearance, { designNo: 'bad' }, null, () => true)?.key).toBe('designNo');
  });
});
