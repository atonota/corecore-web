import { describe, expect, it } from 'vitest';
import { numberInputFormat } from '../number-format';

describe('System Settings sayı biçimi', () => {
  it.each([
    ['#.###,##', '1.234.567,89'],
    ['#,###.##', '1,234,567.89'],
    ['#,##,###.##', '12,34,567.89'],
  ])('%s biçiminde gösterir ve girdiyi geri okur', (pattern, expected) => {
    const props = numberInputFormat(pattern);
    expect(props.formatter?.(1234567.89, { userTyping: false, input: '' })).toBe(expected);
    expect(Number(props.parser?.(expected))).toBe(1234567.89);
  });
});

describe('Yalnız gruplama kullanan sayı biçimi', () => {
  it.each([
    ['#,###', '1,234', '1,234.5'],
    ['#.###', '1.234', '1.234,5'],
  ])('%s biçiminde gruplar ve gruplu girdiyi tam sayı okur', (pattern, grouped, fraction) => {
    const props = numberInputFormat(pattern);
    expect(props.formatter?.(1234, { userTyping: false, input: '' })).toBe(grouped);
    expect(Number(props.parser?.(grouped))).toBe(1234);
    expect(props.formatter?.(1234.5, { userTyping: false, input: '' })).toBe(fraction);
    expect(Number(props.parser?.(fraction))).toBe(1234.5);
  });
});
