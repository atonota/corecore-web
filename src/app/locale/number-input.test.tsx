/** What the user types is read with the separators that the screen shows. */
import { fireEvent, render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { InputNumber } from '@/components/controls';

import { LanguageProvider, useSetFormatting } from './index';
import { countryRules } from './country-formats';
import { parseTypedNumber, type NumberFormatCode } from './country-number';
import type { UnreadNumber } from './unread-number';
import { useNumberInput, type NumberInputOptions } from './useNumberInput';

type Digits = Omit<NumberInputOptions, 'value' | 'onChange'>;
type Shown = Digits & { start?: number; readOnly?: boolean };

const DE = '#.###,##';
const US = '#,###.##';
const FR = '# ###,##';
const CH = "#'###.##";
const SPACE_POINT = '# ###.##';
const IN = '#,##,###.##';

describe('parseTypedNumber', () => {
  it.each<[NumberFormatCode, string, string]>([
    // The country's own separators.
    [DE, '1.234,56', '1234.56'],
    [DE, '1.234', '1234'],
    [DE, '1.234.567', '1234567'],
    [DE, '1234,56', '1234.56'],
    [DE, '0,5', '0.5'],
    [DE, '-1.234,5', '-1234.5'],
    [DE, '1.234,', '1234.'],
    [US, '1,234.56', '1234.56'],
    [US, '1,234', '1234'],
    [US, '1.234', '1.234'],
    [FR, '1 234,56', '1234.56'],
    [FR, '1\u202f234,56', '1234.56'],
    [CH, "1'234.56", '1234.56'],
    [CH, '1’234.56', '1234.56'],
    [SPACE_POINT, '1 234.56', '1234.56'],
    [IN, '12,34,567.5', '1234567.5'],
    [IN, '1,234,567.5', '1234567.5'],
    [IN, '12,34,567', '1234567'],
    [IN, '1,234,567', '1234567'],
    [IN, '1,00,000', '100000'],
    // The other mark is the decimal mark only where it is not the country's thousands mark.
    [CH, '1,5', '1.5'],
    [FR, '1.5', '1.5'],
    // Swapped marks are still clear when both are there.
    [DE, '1,234.56', '1234.56'],
    [US, '1.234,56', '1234.56'],
    [CH, '1.234,56', '1234.56'],
    // Currency sign, full-width and Arabic digits.
    [DE, '1.234,56 €', '1234.56'],
    [US, '$ 1,234', '1234'],
    [US, '\uff11\uff0c\uff12\uff13\uff14\uff0e\uff15', '1234.5'],
    [US, '\u0661\u066c\u0662\u0663\u0664\u066b\u0665', '1234.5'],
    [DE, '\u22125', '-5'],
    [DE, '', ''],
  ])('%s: %j -> %j', (code, typed, expected) => {
    expect(parseTypedNumber(typed, code)).toBe(expected);
  });

  it.each<[NumberFormatCode, string]>([
    [DE, '1.23.4'],
    [DE, '1.234,56,7'],
    [DE, '1.234.56'],
    [US, '1,2,3'],
    [US, '12,34,567'],
    [US, '1.2.3'],
    [DE, '12abc'],
    // The country's thousands mark is never a decimal mark.
    [US, '1,2345'],
    [US, '1,5'],
    [US, '0,125'],
    [US, '12,'],
    [DE, '1.5'],
    [DE, '0.500'],
    [DE, '1.2345'],
    [DE, '1234.567'],
    [IN, '12,34'],
    [IN, '1,23,4567'],
    [IN, '12,345,67'],
    // One number uses one way of grouping.
    [IN, '1,234,56,789'],
    // A space or an apostrophe between digits is a thousands mark too.
    [FR, '1 23'],
    [US, '12 5'],
    [CH, "1'23"],
    // A sign that is not a mark is not thrown away.
    [US, '(1,234)'],
    [US, '12/5'],
    [US, '1:30'],
    [US, '1e5'],
    [US, '$'],
    [US, '-'],
  ])('%s: belirsiz %j sayı sayılmaz', (code, typed) => {
    expect(Number(parseTypedNumber(typed, code))).toBeNaN();
  });

  it('gruplama kapalıysa tek işaret hep ondalıktır (koordinat)', () => {
    expect(parseTypedNumber('52.520', DE, false)).toBe('52.520');
    expect(parseTypedNumber('52,520', US, false)).toBe('52.520');
  });
});

type Value = number | UnreadNumber | null;

function Field(props: Shown & { onValue: (value: Value) => void }) {
  const { onValue, start, readOnly = false, ...options } = props;
  const [value, setValue] = useState<Value>(start ?? null);
  const setFormatting = useSetFormatting();
  const change = (next: Value) => {
    setValue(next);
    onValue(next);
  };
  const numberInput = useNumberInput({ ...options, value, onChange: change });
  return (
    <>
      <InputNumber<number>
        aria-label="Tutar"
        readOnly={readOnly}
        value={typeof value === 'number' ? value : null}
        {...(options.precision === undefined ? {} : { precision: options.precision })}
        {...numberInput}
        onChange={change}
      />
      <button
        type="button"
        onClick={() => setFormatting({ country: countryRules({ number_format: DE }) })}
      >
        Almanya
      </button>
    </>
  );
}

function show(code: NumberFormatCode | undefined, options: Shown) {
  const onValue = vi.fn();
  const country = countryRules(code && { number_format: code });
  render(
    <LanguageProvider initialLanguage="en" initialFormatting={{ country }}>
      <Field {...options} onValue={onValue} />
    </LanguageProvider>,
  );
  return { onValue, input: screen.getByRole<HTMLInputElement>('spinbutton', { name: 'Tutar' }) };
}

// rc-util runs layout effects late in tests, so `country-formats.spec.ts` checks the selection.
describe('useNumberInput', () => {
  it.each<[NumberFormatCode, string, number, string, string]>([
    [DE, '1.234,56', 1234.56, '1.234,56', '1234,56'],
    [US, '1,234.56', 1234.56, '1,234.56', '1234.56'],
    [IN, '12,34,567.5', 1234567.5, '12,34,567.50', '1234567.50'],
    [CH, "1'234.5", 1234.5, '1’234.50', '1234.50'],
    [FR, '1 234,5', 1234.5, '1\u00a0234,50', '1234,50'],
    [SPACE_POINT, '1234.5', 1234.5, '1\u00a0234.50', '1234.50'],
    [CH, '1,5', 1.5, '1.50', '1.50'],
    [DE, '1.234', 1234, '1.234,00', '1234,00'],
    [DE, '-1234567,5', -1234567.5, '-1.234.567,50', '-1234567,50'],
    [DE, '999', 999, '999,00', '999,00'],
    [IN, '1,234,567', 1234567, '12,34,567.00', '1234567.00'],
  ])(
    '%s: %j yazılınca değer %d, kutuda %j, odakta %j',
    async (code, typed, value, shown, plain) => {
      const user = userEvent.setup();
      const { onValue, input } = show(code, { precision: 2 });
      await user.type(input, typed);
      // The text stays as typed until the user leaves the field.
      expect(input).toHaveValue(typed);
      await user.tab();
      expect(onValue).toHaveBeenLastCalledWith(value);
      expect(input).toHaveValue(shown);
      // Leaving the field again changes nothing.
      onValue.mockClear();
      await user.click(input);
      expect(input).toHaveValue(plain);
      await user.tab();
      expect(onValue).not.toHaveBeenCalled();
      expect(input).toHaveValue(shown);
    },
  );

  it('odakta son rakamları silmek sayıyı bozmaz', async () => {
    const user = userEvent.setup();
    const { onValue, input } = show(DE, { start: 1234567 });
    expect(input).toHaveValue('1.234.567');
    await user.click(input);
    await user.keyboard('{End}{Backspace}{Backspace}');
    expect(input).toHaveValue('12345');
    await user.tab();
    expect(onValue).toHaveBeenLastCalledWith(12345);
    expect(input).toHaveValue('12.345');
  });

  it('Enter alandan çıkmaz, metin düz kalır', async () => {
    const user = userEvent.setup();
    const { input } = show(DE, { precision: 2 });
    await user.type(input, '1.234,5{Enter}');
    expect(input).toHaveValue('1234,50');
    await user.tab();
    expect(input).toHaveValue('1.234,50');
  });

  it('salt okunur alan odakta da gruplu kalır', async () => {
    const user = userEvent.setup();
    const { onValue, input } = show(DE, { precision: 2, start: 1234.5, readOnly: true });
    expect(input).toHaveValue('1.234,50');
    await user.click(input);
    expect(input).toHaveFocus();
    expect(input).toHaveValue('1.234,50');
    await user.tab();
    expect(onValue).not.toHaveBeenCalled();
  });

  it('tarayıcı penceresi arkaya geçince metin düz kalır', async () => {
    const user = userEvent.setup();
    const { onValue, input } = show(DE, { precision: 2, start: 1234.5 });
    await user.tab();
    // The window sends blur, but the field stays the active element of the page.
    fireEvent.blur(input);
    expect(document.activeElement).toBe(input);
    expect(input).toHaveValue('1234,50');
    fireEvent.focus(input);
    await user.tab();
    expect(input).toHaveValue('1.234,50');
    expect(onValue).not.toHaveBeenCalled();
  });

  it.each([
    ['koordinat', false, 1234.5, '1234,5'],
    ['yıl gibi okunan tam sayı', 'read', 2026, '2026'],
  ] as const)('%s alanı binlik işareti göstermez', async (_name, grouping, start, shown) => {
    const { input } = show(DE, { grouping, start });
    expect(input).toHaveValue(shown);
  });

  it('1.234,56 hiçbir ülke biçiminde 1.23456 olmaz', () => {
    for (const code of [DE, US, FR, CH, SPACE_POINT, IN] as const)
      expect(parseTypedNumber('1.234,56', code)).toBe('1234.56');
  });

  it('üç ondalıklı kayıtlı değer, alana girip çıkınca bin katına çıkmaz', async () => {
    const user = userEvent.setup();
    for (const code of [DE, US] as const) {
      const { onValue, input } = show(code, { start: 1.234 });
      expect(input).toHaveValue(code === DE ? '1,234' : '1.234');
      await user.click(input);
      await user.tab();
      expect(onValue).not.toHaveBeenCalled();
      document.body.innerHTML = '';
    }
  });

  it('tam sayı alanında binlik işareti sayıyı bölmez', async () => {
    const user = userEvent.setup();
    const { onValue, input } = show(DE, { precision: 0, grouping: 'read' });
    await user.type(input, '1.234');
    await user.tab();
    expect(onValue).toHaveBeenLastCalledWith(1234);
    expect(input).toHaveValue('1234');
  });

  it('kutuyu boşaltmak değeri siler', async () => {
    const user = userEvent.setup();
    const { onValue, input } = show(DE, { precision: 2, start: 5 });
    await user.clear(input);
    await user.tab();
    expect(onValue).toHaveBeenLastCalledWith(null);
    expect(input).toHaveValue('');
  });

  it('ok tuşu değeri ülkenin işaretiyle yazar', async () => {
    const user = userEvent.setup();
    const { onValue, input } = show(DE, { precision: 2, start: 1.5 });
    await user.type(input, '{ArrowUp}');
    expect(onValue).toHaveBeenLastCalledWith(2.5);
    expect(input).toHaveValue('2,50');
  });

  it('biçim geç gelirse açık alan yeni işaretle yazılır, değer değişmez', async () => {
    const user = userEvent.setup();
    const { onValue, input } = show(undefined, { start: 1.234 });
    expect(input).toHaveValue('1.234');
    await user.click(screen.getByRole('button', { name: 'Almanya' }));
    expect(input).toHaveValue('1,234');
    expect(screen.getByRole('spinbutton', { name: 'Tutar' })).toBe(input);
    await user.click(input);
    await user.tab();
    expect(onValue).not.toHaveBeenCalled();
  });

  it('biçim kullanıcı alandayken gelirse metin düz kalır, çıkınca gruplanır', async () => {
    const user = userEvent.setup();
    const { onValue, input } = show(undefined, { start: 1234.5 });
    await user.click(input);
    fireEvent.click(screen.getByRole('button', { name: 'Almanya' }));
    expect(input).toHaveFocus();
    expect(input).toHaveValue('1234,5');
    await user.tab();
    expect(input).toHaveValue('1.234,5');
    expect(onValue).not.toHaveBeenCalled();
  });

  it('ülke biçimi yoksa yalnız odak izlenir, sayıya dokunulmaz', () => {
    const { result } = renderHook(() =>
      useNumberInput({ precision: 2, value: null, onChange: vi.fn() }),
    );
    expect(Object.keys(result.current).sort()).toEqual(['onBlur', 'onFocus']);
  });
});
