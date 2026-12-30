import Decimal from 'decimal.js';

// 只在明确的数值列使用，保持高精度字符串排序，空白沿用表头的文本回退。
export function compareNumber(left: unknown, right: unknown) {
  const numeric = (value: unknown): value is string | number => typeof value === 'number'
    ? Number.isFinite(value)
    : typeof value === 'string' && /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d{1,3})?$/.test(value);
  return numeric(left) && numeric(right) ? new Decimal(left).cmp(right) : undefined;
}

// 仅用于明确的数值字段。保留高精度原文，不经浮点转换、舍入或科学计数法。
export function displayDecimal(value: unknown): string {
  if (value == null || value === '') return '—';
  if (typeof value !== 'string' && typeof value !== 'number') return '—';
  let text = typeof value === 'string' ? value : String(value);
  // Jackson 的 BigDecimal.toString() 可能返回 1.1E-7 或 0E-8。只移动小数点，尾数始终以字符串处理。
  const exponent = /^([+-]?)(\d+)(?:\.(\d+))?[eE]([+-]?\d{1,3})$/.exec(text);
  if (exponent) {
    const [, sign, integer, fraction = '', power] = exponent;
    const digits = integer + fraction;
    const point = integer.length + parseInt(power, 10);
    const whole = point <= 0 ? '0' : digits.slice(0, point).padEnd(point, '0').replace(/^0+(?=\d)/, '');
    const tail = point < 0 ? '0'.repeat(-point) + digits : digits.slice(point);
    text = sign + whole + '.' + (tail || '0');
  }
  if (!/^[+-]?\d+\.\d+$/.test(text)) return text;
  const compact = text.replace(/0+$/, '').replace(/\.$/, '');
  return compact === '-0' ? '0' : compact;
}

// 输入过程中保留光标前的零和小数点，清空时不把占位符写进编辑框。
export function decimalInput(value: string | number | undefined, info: { userTyping: boolean; input: string }): string {
  if (info.userTyping) return info.input;
  return value == null || value === '' ? '' : displayDecimal(value);
}

// InputNumber 首次收到指数形式的字符串时会绕过 formatter。仅展开控件入参，不改变草稿。
export function decimalControlValue(value: string | number | null | undefined) {
  if (value == null) return undefined;
  return /[eE]/.test(String(value)) ? displayDecimal(value) : value;
}
