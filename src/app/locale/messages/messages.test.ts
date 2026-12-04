import { describe, expect, it } from 'vitest';

import { createTranslator, formatMessage, MessageFormatError } from './format-message';

/**
 * Test catalogue. Polish and Arabic text exists only in tests.
 * The product catalogue has no such languages.
 * The test shows that plural choice follows the language's rule.
 */
const fixture = createTranslator({
  source: 'en-GB',
  catalogs: {
    'en-GB': {
      'files.count': '{count, plural, one {# file} other {# files}}',
      'door.action.open': 'Open',
      'door.status.open': 'Open',
      'greeting.named': 'Hello {name}, you have {count, plural, one {# task} other {# tasks}}.',
    },
    tr: {
      'files.count': '{count, plural, other {# dosya}}',
      'door.action.open': 'Aç',
      'door.status.open': 'Açık',
      'greeting.named': 'Merhaba {name}, {count, plural, other {# işiniz}} var.',
    },
    pl: {
      'files.count': '{count, plural, one {# plik} few {# pliki} many {# plików} other {# pliku}}',
    },
    ar: {
      'files.count':
        '{count, plural, zero {لا ملفات} one {ملف واحد} two {ملفان} few {ملفات قليلة} many {ملفات كثيرة} other {ملف}}',
    },
  },
});

describe('çoğul biçimi dilin kuralına uyar (Intl.PluralRules)', () => {
  it('Lehçe 1, 2 ve 5 için üç ayrı biçim çıkar', () => {
    const forms = [1, 2, 5].map((count) => fixture('pl', 'files.count', { count }));
    expect(forms).toEqual(['1 plik', '2 pliki', '5 plików']);
    expect(new Set(forms).size).toBe(3);
  });

  it('Arapça 0, 1, 2, 3, 11 ve 100 için doğru biçim çıkar', () => {
    const forms = [0, 1, 2, 3, 11, 100].map((count) => fixture('ar', 'files.count', { count }));
    expect(forms).toEqual(['لا ملفات', 'ملف واحد', 'ملفان', 'ملفات قليلة', 'ملفات كثيرة', 'ملف']);
  });

  it('kesin sayı biçimi kategoriden önce gelir', () => {
    expect(
      formatMessage('en-GB', '{n, plural, =0 {none} one {# item} other {# items}}', { n: 0 }),
    ).toBe('none');
  });

  it('# işareti sayıyı dilin biçimiyle yazar', () => {
    expect(formatMessage('en-GB', '{n, plural, other {# rows}}', { n: 12345 })).toBe('12,345 rows');
    expect(formatMessage('tr-TR', '{n, plural, other {# satır}}', { n: 12345 })).toBe(
      '12.345 satır',
    );
  });
});

describe('ileti tam cümle olarak çevrilir', () => {
  it('değişken cümlenin içindedir; sözcük sırası dile göre değişir', () => {
    expect(fixture('en-GB', 'greeting.named', { name: 'Ayşe', count: 2 })).toBe(
      'Hello Ayşe, you have 2 tasks.',
    );
    expect(fixture('tr', 'greeting.named', { name: 'Ayşe', count: 2 })).toBe(
      'Merhaba Ayşe, 2 işiniz var.',
    );
  });

  it('çeviri eksikse kaynak katalog (en-GB) metni görünür', () => {
    expect(fixture('pl', 'door.action.open')).toBe('Open');
  });

  it('anahtar hiçbir katalogda yoksa anahtarın kendisi görünür', () => {
    expect(fixture('tr', 'missing.key' as never)).toBe('missing.key');
  });
});

describe('değişkenin adı vardır', () => {
  it('adlı değişken yerine konur', () => {
    expect(formatMessage('en-GB', 'Hello {name}.', { name: 'Ayşe' })).toBe('Hello Ayşe.');
  });

  it('sırayla verilen değişken kabul edilmez', () => {
    expect(() => formatMessage('en-GB', 'Hello {0}.', { 0: 'Ayşe' })).toThrow(MessageFormatError);
  });

  it('çoğulda other biçimi zorunludur', () => {
    expect(() => formatMessage('en-GB', '{n, plural, one {# row}}', { n: 1 })).toThrow(
      MessageFormatError,
    );
  });

  it('kapanmayan ayraç hata verir', () => {
    expect(() => formatMessage('en-GB', 'Hello {name', { name: 'x' })).toThrow(MessageFormatError);
  });
});

describe('eylem ve durum ayrı anahtardır', () => {
  it('"Aç" düğmesi ve "Açık" durumu iki ayrı anahtardan gelir', () => {
    expect(fixture('tr', 'door.action.open')).toBe('Aç');
    expect(fixture('tr', 'door.status.open')).toBe('Açık');
    // In English the two words are spelt the same. The keys are still separate.
    expect(fixture('en-GB', 'door.action.open')).toBe(fixture('en-GB', 'door.status.open'));
  });
});

describe('bozuk ileti ekranı düşürmez', () => {
  const broken = createTranslator({
    source: 'en-GB',
    catalogs: {
      'en-GB': {
        'a.ok': 'Saved {name}.',
        'a.sourceBroken': 'Broken } source',
      },
      tr: {
        'a.ok': 'Kaydedildi } {name}',
        'a.sourceBroken': 'Bozuk } çeviri',
      },
    },
  });

  it('çeviri bozuksa kaynak katalogdaki metin görünür', () => {
    expect(broken('tr', 'a.ok', { name: 'Ayşe' })).toBe('Saved Ayşe.');
  });

  it('kaynak metin de bozuksa anahtarın kendisi görünür', () => {
    expect(broken('tr', 'a.sourceBroken')).toBe('a.sourceBroken');
    expect(broken('en-GB', 'a.sourceBroken')).toBe('a.sourceBroken');
  });

  it('formatMessage bozuk iletide hata vermeyi sürdürür', () => {
    expect(() => formatMessage('en-GB', 'Broken } source')).toThrow(MessageFormatError);
  });
});

describe('çoğulda sayı olmayan değer', () => {
  const message = '{count, plural, =0 {No files} one {# file} other {# files}}';

  it('boş metin sıfır sayılmaz; yer tutucu görünür', () => {
    expect(formatMessage('en-GB', message, { count: '' })).toBe('{count}');
    expect(formatMessage('en-GB', message, { count: '  ' })).toBe('{count}');
  });

  it('sayı yazan metin sayı sayılır', () => {
    expect(formatMessage('en-GB', message, { count: '0' })).toBe('No files');
    expect(formatMessage('en-GB', message, { count: '2' })).toBe('2 files');
  });
});

describe('biçimleyici yalnız nesnenin kendi alanını okur', () => {
  const inherited = ['constructor', 'toString', '__proto__'] as const;

  it.each(inherited)('değeri verilmeyen {%s} değişkeni yer tutucu olarak kalır', (name) => {
    expect(formatMessage('en-GB', `Hello {${name}}`)).toBe(`Hello {${name}}`);
    expect(formatMessage('en-GB', `Hello {${name}}`, { other: 'x' })).toBe(`Hello {${name}}`);
  });

  it.each(inherited)('nesnenin kendi {%s} alanı yerine konur', (name) => {
    const values = JSON.parse(`{"${name}":"Ada"}`) as Record<string, string>;
    expect(formatMessage('en-GB', `Hello {${name}}`, values)).toBe('Hello Ada');
  });

  it('ata nesneden gelen değer okunmaz', () => {
    const values = Object.create({ name: 'Ada', count: 2 }) as Record<string, string | number>;
    expect(formatMessage('en-GB', 'Hello {name}', values)).toBe('Hello {name}');
    expect(formatMessage('en-GB', '{count, plural, one {# file} other {# files}}', values)).toBe(
      '{count}',
    );
  });

  it.each(inherited)('çoğulda değeri verilmeyen {%s} yer tutucu olarak kalır', (name) => {
    const message = `{${name}, plural, one {# file} other {# files}}`;
    expect(formatMessage('en-GB', message)).toBe(`{${name}}`);
  });
});
