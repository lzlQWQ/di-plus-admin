import { describe, expect, it } from 'vitest';
import { decimalInput, displayDecimal } from '../decimal';

describe('高精度数值展示', () => {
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

  it('保留输入中间态，清空与零不同', () => {
    expect(decimalInput('1', { userTyping: true, input: '1.00' })).toBe('1.00');
    expect(decimalInput('1.00', { userTyping: false, input: '1.00' })).toBe('1');
    expect(decimalInput(undefined, { userTyping: false, input: '' })).toBe('');
    expect(displayDecimal(null)).toBe('—');
    expect(displayDecimal(0)).toBe('0');
  });
});
