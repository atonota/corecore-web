// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import { createFormatter, parseDocumentDatetime } from './format';

/** 27 November 2026 is a Friday. */
const FRIDAY = '2026-11-27';

describe('createFormatter: biçim dili kullanıcının dilidir (IC-13)', () => {
  const en = createFormatter({ language: 'en', timeZone: 'UTC', currency: 'TRY' });
  const tr = createFormatter({ language: 'tr', timeZone: 'UTC', currency: 'TRY' });

  it('dil en olunca sayı İngiliz İngilizcesi biçiminde yazılır', () => {
    expect(en.number(1234567.5)).toBe('1,234,567.5');
    expect(tr.number(1234567.5)).toBe('1.234.567,5');
  });

  it('dil en olunca tarih İngiliz İngilizcesi biçiminde yazılır', () => {
    expect(en.intl).toBe('en-GB');
    expect(en.date(FRIDAY)).toBe('Friday, 27 November 2026');
    expect(new Intl.DateTimeFormat(en.intl, { timeZone: 'UTC' }).format(new Date(FRIDAY))).toBe(
      '27/11/2026',
    );
    expect(tr.date(FRIDAY)).toBe('27 Kasım 2026 Cuma');
  });

  it('okunamayan tarih olduğu gibi döner', () => {
    expect(en.date('tarih yok')).toBe('tarih yok');
  });

  it('para, açılış verisindeki para birimiyle ve kullanıcının diliyle yazılır', () => {
    expect(en.currency(1234.5)).toContain('1,234.50');
    expect(en.currency(1234.5)).toContain('TRY');
    expect(tr.currency(1234.5)).toContain('1.234,50');
  });

  it('İngiliz sterlini en-GB biçiminde yazılır', () => {
    expect(en.currency(1234.5, 'GBP')).toBe('£1,234.50');
  });

  it('para birimi yoksa tutar düz sayı olarak yazılır', () => {
    const none = createFormatter({ language: 'en', timeZone: 'UTC', currency: null });
    expect(none.currency(1234.5)).toBe('1,234.5');
  });

  it('liste kullanıcının diliyle bağlanır', () => {
    expect(en.list(['a', 'b', 'c'])).toBe('a, b and c');
    expect(tr.list(['a', 'b', 'c'])).toBe('a, b ve c');
  });
});

describe('saat dilimi açılış verisinden gelir (IC-13)', () => {
  const instant = new Date('2026-11-27T06:05:00Z');

  it('saat, sitenin saat diliminde yazılır', () => {
    const istanbul = createFormatter({
      language: 'tr',
      timeZone: 'Europe/Istanbul',
      currency: null,
    });
    const newYork = createFormatter({
      language: 'tr',
      timeZone: 'America/New_York',
      currency: null,
    });
    expect(istanbul.time(instant)).toBe('09:05');
    expect(newYork.time(instant)).toBe('01:05');
  });

  it('Frappe tarih-saat değeri sitenin saat dilimiyle okunur', () => {
    expect(parseDocumentDatetime('2026-11-27 09:05:00', 'Europe/Istanbul')?.toISOString()).toBe(
      '2026-11-27T06:05:00.000Z',
    );
    expect(parseDocumentDatetime('2026-11-27 09:05:00', 'America/New_York')?.toISOString()).toBe(
      '2026-11-27T14:05:00.000Z',
    );
    // Daylight saving time: New York is UTC-4.
    expect(
      parseDocumentDatetime('2026-07-01 09:05:00.123456', 'America/New_York')?.toISOString(),
    ).toBe('2026-07-01T13:05:00.123Z');
  });

  it('saat farkı yazılı değer kesin an olarak okunur', () => {
    expect(parseDocumentDatetime('2026-11-27T06:05:00Z', 'America/New_York')?.toISOString()).toBe(
      '2026-11-27T06:05:00.000Z',
    );
  });

  it('okunamayan tarih-saat değeri sonuç vermez', () => {
    expect(parseDocumentDatetime('tarih yok', 'Europe/Istanbul')).toBeUndefined();
    expect(parseDocumentDatetime('2026-13-40 25:99:00', 'Europe/Istanbul')).toBeUndefined();
  });

  it('Frappe tarih-saat değeri sitenin saatiyle ve kullanıcının diliyle yazılır', () => {
    const en = createFormatter({ language: 'en', timeZone: 'America/New_York', currency: null });
    expect(en.documentDateTime('2026-11-27 09:05:00')).toBe('Friday, 27 November 2026 at 09:05');
  });
});

describe('yaz saati gecesinde tekrarlanan saat ayrı görünür (AJA-1931)', () => {
  // In London, 01:30 on 25 October 2026 happens twice.
  const first = '2026-10-25T01:30:00+01:00';
  const second = '2026-10-25T01:30:00+00:00';

  it('iki an saat dilimi kısaltmasıyla ayrılır', () => {
    const en = createFormatter({ language: 'en', timeZone: 'Europe/London', currency: null });
    expect(en.documentDateTime(first)).toBe('Sunday, 25 October 2026 at 01:30 BST');
    expect(en.documentDateTime(second)).toBe('Sunday, 25 October 2026 at 01:30 GMT');
    expect(en.dateTime(new Date(first))).toBe('Sunday, 25 October 2026 at 01:30 BST');
  });

  it('Türkçede de iki an ayrı görünür', () => {
    const tr = createFormatter({ language: 'tr', timeZone: 'Europe/London', currency: null });
    expect(tr.documentDateTime(first)).not.toBe(tr.documentDateTime(second));
  });

  it('tekrarlanmayan saatte metin değişmez', () => {
    const en = createFormatter({ language: 'en', timeZone: 'Europe/London', currency: null });
    expect(en.documentDateTime('2026-10-25T03:30:00+00:00')).toBe(
      'Sunday, 25 October 2026 at 03:30',
    );
    // The hour skipped in March is not repeated. So no abbreviation is added.
    expect(en.documentDateTime('2026-03-29T02:30:00+01:00')).toBe('Sunday, 29 March 2026 at 02:30');
  });
});

describe('saat dilimi yazmayan değer kısaltma almaz (AJA-2912)', () => {
  const en = createFormatter({ language: 'en', timeZone: 'Europe/London', currency: null });
  const first = '2026-10-25T01:30:00+01:00';
  const second = '2026-10-25T01:30:00Z';

  it('saat dilimi yazmayan değer tekrarlanan saatte kısaltmasız yazılır', () => {
    // In London this value can mean two different instants. The screen cannot know which one.
    expect(en.documentDateTime('2026-10-25 01:30:00')).toBe('Sunday, 25 October 2026 at 01:30');
    expect(en.documentTime('2026-10-25 01:30:00')).toBe('01:30');
  });

  it('saat farkı yazan değer kısaltma alır', () => {
    expect(en.documentDateTime(first)).toBe('Sunday, 25 October 2026 at 01:30 BST');
    expect(en.documentDateTime(second)).toBe('Sunday, 25 October 2026 at 01:30 GMT');
    expect(en.documentTime(first)).toBe('01:30 BST');
    expect(en.documentTime(second)).toBe('01:30 GMT');
  });

  it('time() tekrarlanan saatte iki anı ayırır', () => {
    expect(en.time(new Date(first))).toBe('01:30 BST');
    expect(en.time(new Date(second))).toBe('01:30 GMT');
  });

  it('time() tekrarlanmayan saatte eski metni yazar', () => {
    expect(en.time(new Date('2026-10-25T03:30:00Z'))).toBe('03:30');
    // 02:00 GMT is outside the repeated hour.
    expect(en.time(new Date('2026-10-25T02:00:00Z'))).toBe('02:00');
    expect(en.dateTime(new Date('2026-10-25T02:00:00Z'))).toBe('Sunday, 25 October 2026 at 02:00');
    // The hour skipped in March is not repeated.
    expect(en.time(new Date('2026-03-29T02:30:00+01:00'))).toBe('02:30');
    expect(en.documentTime('2026-03-29T02:30:00+01:00')).toBe('02:30');
    expect(en.documentDateTime('2026-03-29 02:30:00')).toBe('Sunday, 29 March 2026 at 02:30');
  });

  it('okunamayan değer için saat yazılmaz', () => {
    expect(en.documentTime('yarın')).toBeUndefined();
  });

  it('saat farkı biçimleyicisi aynı saat dilimi için yalnız bir kez kurulur', () => {
    // No other test uses this time zone. So the count starts from zero.
    const zone = 'Pacific/Auckland';
    const original = Intl.DateTimeFormat;
    let built = 0;
    const spy = vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(function (
      locales?: Intl.LocalesArgument,
      options?: Intl.DateTimeFormatOptions,
    ) {
      if (options?.hourCycle === 'h23' && options.timeZone === zone) built += 1;
      return new original(locales, options);
    } as typeof Intl.DateTimeFormat);
    try {
      const nz = createFormatter({ language: 'en', timeZone: zone, currency: null });
      nz.dateTime(new Date('2026-11-27T06:05:00Z'));
      nz.time(new Date('2026-11-27T07:05:00Z'));
      nz.documentDateTime('2026-11-27 09:05:00');
      createFormatter({ language: 'tr', timeZone: zone, currency: null }).documentDateTime(
        '2026-11-28 09:05:00',
      );
    } finally {
      spy.mockRestore();
    }
    expect(built).toBe(1);
  });
});

describe('bozuk açılış verisi biçimleri düşürmez (IC-13)', () => {
  const instant = new Date(Date.UTC(2026, 10, 27, 6, 5));

  it('geçersiz saat dilimi yok sayılır ve tarayıcının saat dilimi kullanılır', () => {
    const broken = createFormatter({ language: 'en', timeZone: 'Mars/Base', currency: null });
    const browser = createFormatter({ language: 'en', timeZone: null, currency: null });
    expect(broken.timeZone).toBeUndefined();
    expect(broken.time(instant)).toBe(browser.time(instant));
    expect(broken.documentDateTime('2026-11-27 09:05:00')).toBe(
      browser.documentDateTime('2026-11-27 09:05:00'),
    );
  });

  it('geçersiz saat dilimiyle Frappe değeri tarayıcının saatiyle okunur', () => {
    expect(parseDocumentDatetime('2026-11-27 09:05:00', 'Mars/Base')).toEqual(
      new Date(2026, 10, 27, 9, 5, 0),
    );
  });

  it('geçersiz site para birimi yok sayılır ve tutar düz sayı yazılır', () => {
    const en = createFormatter({ language: 'en', timeZone: 'UTC', currency: 'XX' });
    expect(en.currencyCode).toBeNull();
    expect(en.currency(1234.5)).toBe('1,234.5');
  });

  it('geçersiz para kodu verilirse tutar düz sayı yazılır', () => {
    const en = createFormatter({ language: 'en', timeZone: 'UTC', currency: 'TRY' });
    expect(en.currency(1234.5, 'XX')).toBe('1,234.5');
  });
});
