import Decimal from 'decimal.js';
import { RE2JS } from 're2js';
import type { Appearance } from './page-design';

export type FieldRule = {
  kind: 'TEXT' | 'MULTI' | 'DATE' | 'NUMBER';
  min?: string;
  max?: string;
  scale?: number;
  pattern?: string;
  message?: string;
  serverValidate?: boolean;
};

const units = { TEXT: '字符数', MULTI: '选项数', DATE: '日期', NUMBER: '数值' };
function validDate(value: string) {
  const date = new Date(value);
  return /^\d{4}-\d\d-\d\d$/.test(value) && Number.isFinite(date.getTime()) && date.toISOString().startsWith(value);
}
function compare(kind: FieldRule['kind'], a: string, b: string) {
  return kind === 'DATE' ? a.localeCompare(b) : new Decimal(a).cmp(b);
}
export function configurationError(rule: FieldRule, textLimit = 10000) {
  const { kind, min, max, pattern, scale, message } = rule;
  if (!min && !max && scale == null && !pattern) return '请至少设置一项校验条件';
  if (message && (message.length > 100 || Array.from(message).some((c) => c.charCodeAt(0) < 32))) return '提示最多 100 字且不能换行';
  if (scale != null && (kind !== 'NUMBER' || !Number.isInteger(scale) || scale < 0 || scale > 12)) return '小数位须为 0 至 12 的整数';
  if (pattern) {
    if (kind !== 'TEXT' || pattern.length > 200 || !pattern.trim()) return '请填写 200 字符以内的正则表达式';
    try {
      RE2JS.compile(pattern);
    } catch {
      return '正则无效，请检查括号和 RE2 语法';
    }
  }
  for (const bound of [min, max]) {
    if (!bound) continue;
    if (kind === 'DATE') {
      if (!validDate(bound)) return '请填写有效日期';
    } else if (kind === 'NUMBER') {
      if (!/^-?\d{1,20}(\.\d{1,12})?$/.test(bound)) return '上下限请用十进制数字，最多 20 位整数、12 位小数';
    } else {
      const limit = kind === 'TEXT' ? textLimit : 100;
      if (!/^\d{1,5}$/.test(bound) || Number(bound) > limit) return units[kind] + '须为 0 至 ' + limit + ' 的整数';
    }
  }
  if (min && max && compare(kind, min, max) > 0) return '下限不能大于上限';
  if (max && (kind === 'TEXT' || kind === 'MULTI') && Number(max) === 0) return '上限至少为 1';
  if (min && max && scale != null && new Decimal(min).toDecimalPlaces(scale, Decimal.ROUND_CEIL).gt(max)) {
    return '当前范围内没有符合小数位要求的数值';
  }
}

function parts(input: unknown) {
  return [...new Set((Array.isArray(input) ? input : [input]).map((v) => String(v ?? '').trim()).filter(Boolean))];
}

// 只核对已填写且有变化的值。后端开关不改变网页上的即时检查。
export function violation(rule: FieldRule, input: unknown, previous?: unknown) {
  const values = parts(input);
  if (!values.length) return;
  const old = parts(previous);
  if (JSON.stringify(values) === JSON.stringify(old)) return;
  const { kind, min, max, pattern, scale, message } = rule;
  const value = values[0];
  const size = kind === 'TEXT' ? String(Array.from(value).length) : kind === 'MULTI' ? String(values.length) : value;
  if (kind === 'DATE' && !validDate(value)) return '请填写有效日期';
  if (kind === 'NUMBER') {
    if (!/^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(value)) return '请填写有效数值';
    if (old[0] && /^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(old[0]) && compare(kind, value, old[0]) === 0) return;
  }
  if (min && compare(kind, size, min) < 0) return message || units[kind] + '不能小于 ' + min;
  if (max && compare(kind, size, max) > 0) return message || units[kind] + '不能大于 ' + max;
  if (scale != null && new Decimal(value).decimalPlaces() > scale) return message || '最多保留 ' + scale + ' 位小数';
  if (pattern) {
    try {
      if (!RE2JS.compile(pattern).matcher(value).matches()) return message || '格式不符合要求';
    } catch {
      return '正则无效，请联系页面设计人员';
    }
  }
}

export function mainViolation(appearance: Appearance | undefined, row: object, old: object | null | undefined, write: (key: string) => boolean) {
  for (const [key, rule] of Object.entries(appearance?.valueRules ?? {})) {
    if (!write(key) || !Object.hasOwn(row, key)) continue;
    const message = violation(rule, Reflect.get(row, key), old ? Reflect.get(old, key) : undefined);
    if (message) return { key, message };
  }
}
