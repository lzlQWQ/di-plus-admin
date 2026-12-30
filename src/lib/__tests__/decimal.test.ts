import { describe, expect, it } from 'vitest';
import { compareNumber, decimalControlValue, decimalInput, displayDecimal } from '../decimal';

describe('高精度数值展示', () => {
  it('按真实数值比较负数、数字和超长小数，不将空值或文本回退为零', () => {
    expect(compareNumber('-1.09', '-1.2')).toBe(1);
    expect(compareNumber('9007199254740993.0000000001', '9007199254740993.0000000002')).toBe(-1);
    expect(compareNumber('0.100', 0.1)).toBe(0);
    expect(compareNumber('1E-8', '0.00000001')).toBe(0);
    expect(compareNumber('2.3E-7', '2.4E-7')).toBe(-1);
    expect(compareNumber('1E10000', '1')).toBeUndefined();
    for (const blank of [null, undefined, '—', '不可见', '0件', '']) expect(compareNumber(blank, 0)).toBeUndefined();
  });
  it.each([
    ['1000.0000000000', '1000'],
    ['0.00000011', '0.00000011'],
    ['-1000.01020000', '-1000.0102'],
    ['90071992547409931234.0011000000000', '90071992547409931234.0011'],
    ['-0.000', '0'],
    ['0.0', '0'],
    ['1200', '1200'],
    ['1.00米', '1.00米'],
    ['1.00e-10', '0.0000000001'],
    ['1.1E-7', '0.00000011'],
    ['0E-8', '0'],
    ['-1.209E+3', '-1209'],
    ['1e9999999', '1e9999999'],
  ])('%s 显示为 %s', (input, expected) => expect(displayDecimal(input)).toBe(expected));

  it('首次填入高精度控件时展开指数，普通输入中的小数点和零不变', () => {
    expect(decimalControlValue('1.1E-7')).toBe('0.00000011');
    expect(decimalControlValue('0E-8')).toBe('0');
    expect(decimalControlValue('1.00')).toBe('1.00');
    expect(decimalControlValue('0.')).toBe('0.');
    expect(decimalControlValue(null)).toBeUndefined();
  });

  it('保留输入中间态，清空与零不同', () => {
    expect(decimalInput('1', { userTyping: true, input: '1.00' })).toBe('1.00');
    expect(decimalInput('1.00', { userTyping: false, input: '1.00' })).toBe('1');
    expect(decimalInput(undefined, { userTyping: false, input: '' })).toBe('');
    expect(displayDecimal(null)).toBe('—');
    expect(displayDecimal(0)).toBe('0');
  });
});
