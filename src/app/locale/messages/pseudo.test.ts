import { describe, expect, it } from 'vitest';

import { enGB } from './en-GB';
import { formatMessage, messageArguments } from './format-message';
import {
  PSEUDO_EXPANSION,
  PSEUDO_LOCALES,
  PSEUDO_PARAM,
  PSEUDO_STORAGE_KEY,
  applyPseudoDocument,
  findEmbeddedText,
  pseudoCatalog,
  pseudoMessage,
  readPseudoChoice,
} from './pseudo';

const source: Readonly<Record<string, string>> = enGB;

/** Minimal storage for the activation tests. */
function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

describe('pseudo catalogue is generated from the en-GB catalogue', () => {
  it.each(['ltr', 'rtl'] as const)('%s: has every key of the source catalogue', (kind) => {
    const catalog = pseudoCatalog(enGB, kind);
    expect(Object.keys(catalog).sort()).toEqual(Object.keys(source).sort());
  });

  it.each(['ltr', 'rtl'] as const)('%s: keeps the variables and still formats', (kind) => {
    const catalog: Readonly<Record<string, string>> = pseudoCatalog(enGB, kind);
    for (const [key, message] of Object.entries(catalog)) {
      expect(messageArguments(message).sort(), key).toEqual(
        messageArguments(source[key] ?? '').sort(),
      );
      expect(() => formatMessage('en-GB', message, { count: 3 }), key).not.toThrow();
    }
  });

  it('changes the letters and makes the text at least 30% longer', () => {
    const text = pseudoMessage('Search the menu', 'ltr');
    expect(text).not.toContain('Search');
    expect(text.length).toBeGreaterThanOrEqual(Math.ceil('Search the menu'.length * 1.3));
  });

  it('CW-P22: makes a plain text 35% to 45% longer', () => {
    const visible = (text: string) =>
      text.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/[⟦⟧]/g, '');
    const texts = [
      'Search the menu',
      'Save the record',
      'Accept the terms',
      'You use the service under these terms.',
      'The language did not change. Try again.',
      'Open',
      'Save changes',
    ];
    for (const kind of ['ltr', 'rtl'] as const) {
      for (const text of texts) {
        const result = visible(pseudoMessage(text, kind));
        const growth = result.length / text.length - 1;
        if (text.length >= 10) {
          expect(growth, `${kind} ${result}`).toBeGreaterThanOrEqual(PSEUDO_EXPANSION.min);
          expect(growth, `${kind} ${result}`).toBeLessThanOrEqual(PSEUDO_EXPANSION.max);
        } else {
          // A short text cannot hit the band in whole letters. It still grows by a space and a letter.
          expect(result.length - text.length, result).toBeGreaterThanOrEqual(2);
        }
        expect(result.endsWith(' '), result).toBe(false);
      }
    }
  });

  it('CW-P22: every plain catalogue message of 10 or more letters grows 35% to 45%', () => {
    let checked = 0;
    for (const [key, message] of Object.entries<string>(source)) {
      if (/[{}#]/.test(message) || message.length < 10) continue;
      const result = pseudoMessage(message, 'ltr').replace(/[⟦⟧]/g, '');
      const growth = result.length / message.length - 1;
      expect(growth, key).toBeGreaterThanOrEqual(PSEUDO_EXPANSION.min);
      expect(growth, key).toBeLessThanOrEqual(PSEUDO_EXPANSION.max);
      checked += 1;
    }
    expect(checked).toBeGreaterThan(20);
  });

  it('keeps the plural syntax and the number sign', () => {
    const message = pseudoMessage('{count, plural, one {# row} other {# rows}}', 'ltr');
    expect(formatMessage('en-GB', message, { count: 1 })).toMatch(/1/);
    expect(formatMessage('en-GB', message, { count: 1 })).not.toBe(
      formatMessage('en-GB', message, { count: 5 }),
    );
    expect(formatMessage('en-GB', message, { count: 1234 })).toContain('1,234');
  });

  it('keeps a variable value unchanged', () => {
    const message = pseudoMessage('Saved {name}.', 'ltr');
    expect(formatMessage('en-GB', message, { name: 'Report 7' })).toContain('Report 7');
  });

  it('right-to-left pseudo text carries a right-to-left override', () => {
    expect(pseudoMessage('Source', 'rtl')).toContain('‮');
    expect(pseudoMessage('Source', 'ltr')).not.toContain('‮');
  });
});

describe('test 2: embedded text is caught in the pseudo locale', () => {
  it('pseudo text passes', () => {
    const texts = Object.values(pseudoCatalog(enGB, 'ltr')).map((message) =>
      formatMessage('en-GB', message as string, { count: 2 }),
    );
    expect(findEmbeddedText(texts)).toEqual([]);
  });

  it('right-to-left pseudo text passes', () => {
    const texts = Object.values(pseudoCatalog(enGB, 'rtl')).map((message) =>
      formatMessage('en-GB', message as string, { count: 2 }),
    );
    expect(findEmbeddedText(texts)).toEqual([]);
  });

  it('embedded text fails (negative control)', () => {
    const pseudo = pseudoMessage('Source', 'ltr');
    expect(findEmbeddedText([pseudo, 'Save', '  Kaydet  '])).toEqual(['Save', 'Kaydet']);
  });

  it('text joined to a pseudo message fails', () => {
    const pseudo = pseudoMessage('Source', 'ltr');
    expect(findEmbeddedText([`Total: ${pseudo}`])).toEqual([`Total: ${pseudo}`]);
  });

  it('text between two pseudo messages fails', () => {
    expect(findEmbeddedText(['⟦À one⟧ Save ⟦Ɓ one⟧'])).toEqual(['⟦À one⟧ Save ⟦Ɓ one⟧']);
  });

  it('text made only of pseudo messages passes', () => {
    const one = pseudoMessage('Source', 'ltr');
    const two = pseudoMessage('Save', 'rtl');
    expect(
      findEmbeddedText([`${one} ${two}`, `${one} · 12 ${two}`, `⟦Šàṽé ⟦Ŕéþöŕţ⟧ one⟧`]),
    ).toEqual([]);
  });

  it('an unclosed marker fails', () => {
    expect(findEmbeddedText(['⟦À one', 'À one⟧'])).toEqual(['⟦À one', 'À one⟧']);
  });

  it('text without letters is not a message', () => {
    expect(findEmbeddedText(['', '   ', '12', '·', '1,234.50', '—'])).toEqual([]);
  });
});

describe('pseudo locale opens only in the test build', () => {
  it('is off in the production build even when asked for', () => {
    const storage = memoryStorage({ [PSEUDO_STORAGE_KEY]: PSEUDO_LOCALES.ltr.tag });
    expect(
      readPseudoChoice({
        mode: 'production',
        search: `?${PSEUDO_PARAM}=${PSEUDO_LOCALES.rtl.tag}`,
        storage,
      }),
    ).toBeNull();
    expect(readPseudoChoice({ mode: 'development', search: '', storage })).toBeNull();
  });

  it('is off in the test build until it is asked for', () => {
    expect(readPseudoChoice({ mode: 'e2e', search: '', storage: memoryStorage() })).toBeNull();
    expect(
      readPseudoChoice({ mode: 'e2e', search: `?${PSEUDO_PARAM}=xx`, storage: memoryStorage() }),
    ).toBeNull();
  });

  it('the query string turns it on and the choice survives navigation', () => {
    const storage = memoryStorage();
    const first = readPseudoChoice({
      mode: 'e2e',
      search: `?${PSEUDO_PARAM}=${PSEUDO_LOCALES.rtl.tag}`,
      storage,
    });
    expect(first).toBe(PSEUDO_LOCALES.rtl);
    expect(readPseudoChoice({ mode: 'e2e', search: '', storage })).toBe(PSEUDO_LOCALES.rtl);
  });

  it('the query string value "off" turns it off again', () => {
    const storage = memoryStorage({ [PSEUDO_STORAGE_KEY]: PSEUDO_LOCALES.ltr.tag });
    expect(readPseudoChoice({ mode: 'e2e', search: `?${PSEUDO_PARAM}=off`, storage })).toBeNull();
    expect(readPseudoChoice({ mode: 'e2e', search: '', storage })).toBeNull();
  });
});

describe('test 4: page direction follows the pseudo locale', () => {
  it('right-to-left pseudo locale sets dir to rtl', () => {
    const doc = document.implementation.createHTMLDocument('x');
    applyPseudoDocument(doc, PSEUDO_LOCALES.rtl);
    expect(doc.documentElement.dir).toBe('rtl');
    expect(doc.documentElement.lang).toBe(PSEUDO_LOCALES.rtl.tag);
  });

  it('left-to-right pseudo locale sets dir to ltr', () => {
    const doc = document.implementation.createHTMLDocument('x');
    applyPseudoDocument(doc, PSEUDO_LOCALES.ltr);
    expect(doc.documentElement.dir).toBe('ltr');
    expect(doc.documentElement.lang).toBe(PSEUDO_LOCALES.ltr.tag);
  });
});
