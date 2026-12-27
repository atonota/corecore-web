import { describe, expect, it } from 'vitest';

import { createTranslator, formatMessage, messageArguments } from './format-message';

const translate = createTranslator({
  source: 'en-GB',
  catalogs: {
    'ru-RU': {
      files: '{n, plural, one {# файл} few {# файла} many {# файлов} other {# файла}}',
    },
    'en-GB': { rank: '{n, selectordinal, one {#st} two {#nd} few {#rd} other {#th}}' },
    'fr-FR': {
      arrival:
        '{gender, select, female {Elle est arrivée.} male {Il est arrivé.} other {Arrivée de {name}.}}',
    },
    'de-DE': { names: '{items, list}' },
  },
});

describe('CW-P8', () => {
  it('Rusçada dosya sayısına göre üç farklı biçim seçer', () => {
    expect([1, 3, 5].map((n) => translate('ru-RU', 'files', { n }))).toEqual([
      '1 файл',
      '3 файла',
      '5 файлов',
    ]);
  });

  it('İngilizcede sıra sayısına uygun eki seçer', () => {
    expect(translate('en-GB', 'rank', { n: 2 })).toBe('2nd');
    expect(translate('en-GB', 'rank', { n: 12 })).toBe('12th');
  });

  it('Fransızcada cinsiyet bilinmiyorsa tarafsız ifadeyi seçer', () => {
    for (const values of [{}, { gender: '' }, { gender: 'unknown' }]) {
      expect(translate('fr-FR', 'arrival', { ...values, name: 'Camille' })).toBe(
        'Arrivée de Camille.',
      );
    }
    expect(translate('fr-FR', 'arrival', { gender: 'female' })).toBe('Elle est arrivée.');
  });

  it('Almancada son iki adı und ile bağlar', () => {
    expect(translate('de-DE', 'names', { items: ['A', 'B', 'C'] })).toBe('A, B und C');
  });

  it('seçim için other biçimini zorunlu tutar', () => {
    expect(() => formatMessage('fr-FR', '{gender, select, male {Il}}')).toThrow(/other/);
  });

  it('iç içe seçimlerde değişkenleri ve sıra sayısını korur', () => {
    const message =
      '{n, selectordinal, =2 {{role, select, lead {#nd: {items, list}} other {#}}} other {#th}}';
    expect(messageArguments(message)).toEqual(['n', 'role', 'items']);
    expect(formatMessage('en-GB', message, { n: 2, role: 'lead', items: ['A', 'B'] })).toBe(
      '2nd: A and B',
    );
  });
});
