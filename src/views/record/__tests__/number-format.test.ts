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
