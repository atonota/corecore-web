import { expect, it } from 'vitest';
import { csvSeparator, toCsv } from './model';

it.each(['de-DE', 'fr-FR', 'ru-RU', 'sv-SE', 'nb-NO', 'fi-FI', 'es-ES', 'tr-TR'])(
  '%s uses semicolons',
  (locale) => {
    expect(csvSeparator(locale)).toBe(';');
  },
);

it.each(['en-GB', 'en-US', 'en-CA', 'en-AU', 'de-CH', 'it-CH'])('%s uses commas', (locale) => {
  expect(csvSeparator(locale)).toBe(',');
});

it.each([
  ['en-GB', ',', ';'],
  ['tr-TR', '.', ','],
] as const)('%s with country mark %s uses %s', (locale, mark, separator) => {
  expect(csvSeparator(locale, mark)).toBe(separator);
});

it('quotes semicolons in both headers and values', () => {
  expect(toCsv([{ fieldname: 'a', label: 'A;B' }], [{ a: 'x;y' }], ';')).toBe('"A;B"\r\n"x;y"');
});
