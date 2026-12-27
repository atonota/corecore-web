import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { documentLanguageFromLocale } from '../document-language';
import { UI_LOCALES, matchLocale } from '../language';
import { CRITICAL_MESSAGES, criticalKeys } from './critical';
import { DRAFT_CATALOGS, MACHINE_DRAFT, catalogNameFor, reviewOf, translate } from './index';
import { enGB, type MessageKey } from './en-GB';
import { messageArguments } from './format-message';

/**
 * CW-P50: German, French, Italian and Spanish draft catalogues.
 * The agent wrote the text as a draft. No translation service was called.
 */
const DRAFT_TAGS = ['de-DE', 'fr-FR', 'it-IT', 'es-ES'] as const;
const KEYS = Object.keys(enGB) as MessageKey[];

/** Narrow no-break space (U+202F). French puts it before `?` and `!`. */
const NNBSP = '\u202F';

const draft = (tag: string) => {
  const catalog = DRAFT_CATALOGS[tag];
  if (!catalog) throw new Error(`${tag} kataloğu yok`);
  return catalog;
};

const allText = (tag: string) => Object.values(draft(tag).messages).join('\n');

describe('CW-P50-C dört katalog machine-draft işaretini taşır', () => {
  it.each(DRAFT_TAGS)('%s kataloğu taslak olarak işaretlidir', (tag) => {
    expect(draft(tag).review).toEqual({
      status: 'machine-draft',
      note: 'makine taslağı, insan incelemesi bekler',
    });
    expect(draft(tag).review).toBe(MACHINE_DRAFT);
  });

  it.each(DRAFT_TAGS)('%s kataloğunda kaynak kataloğun bütün anahtarları vardır', (tag) => {
    const messages: Readonly<Record<string, unknown>> = draft(tag).messages;
    expect(Object.keys(messages).sort()).toEqual([...KEYS].sort());
    for (const key of KEYS) {
      expect(typeof messages[key], `${tag}: ${key}`).toBe('string');
      expect((messages[key] as string).trim(), `${tag}: ${key}`).not.toBe('');
    }
  });

  it.each(DRAFT_TAGS)('%s kataloğunda yer tutucular kaynakla aynıdır', (tag) => {
    for (const key of KEYS) {
      expect(messageArguments(draft(tag).messages[key]).sort(), `${tag}: ${key}`).toEqual(
        messageArguments(enGB[key]).sort(),
      );
    }
  });

  it.each(DRAFT_TAGS)('%s dilinde kritik iletiler de taslak işaretlidir', (tag) => {
    const critical = criticalKeys(KEYS, CRITICAL_MESSAGES) as MessageKey[];
    expect(critical.length).toBeGreaterThan(0);
    for (const key of critical) expect(reviewOf(tag, key), `${tag}: ${key}`).toBe(MACHINE_DRAFT);
  });

  it('kaynak katalog ve Türkçe katalog taslak sayılmaz', () => {
    expect(reviewOf('en-GB', 'genui.json.unknownBlock')).toBeUndefined();
    expect(reviewOf('tr-TR', 'genui.json.unknownBlock')).toBeUndefined();
  });

  it.each(DRAFT_TAGS)('%s dilinde çevrilmeyecek ad aynen kalır', (tag) => {
    expect(draft(tag).messages['aiStudio.notConnected.title']).toContain('AI Studio');
  });
});

describe('dört dil kendi metnini gösterir', () => {
  it.each([
    ['de-DE', 'Speichern'],
    ['fr-FR', 'Enregistrer'],
    ['it-IT', 'Salva'],
    ['es-ES', 'Guardar'],
  ] as const)('%s seçilince metin en-GB kataloğuna düşmez', (tag, save) => {
    expect(translate(tag, 'tourDemo.form.save')).toBe(save);
  });

  it.each([
    ['de-DE', '3 Zeilen'],
    ['fr-FR', '3 lignes'],
    ['it-IT', '3 righe'],
    ['es-ES', '3 filas'],
  ] as const)('%s çoğul biçimi çalışır', (tag, text) => {
    expect(translate(tag, 'genui.table.rowCount', { count: 3 })).toBe(text);
  });

  it.each([
    ['de', 'de-DE', 'Deutsch'],
    ['fr', 'fr-FR', 'Français'],
    ['it', 'it-IT', 'Italiano'],
    ['es', 'es-ES', 'Español'],
  ] as const)('%s kodu %s diline eşlenir ve dil düğmesinde görünür', (code, tag, name) => {
    expect(matchLocale(code)).toBe(tag);
    expect(catalogNameFor(code)).toBe(tag);
    expect(UI_LOCALES.find((entry) => entry.tag === tag)?.name).toBe(name);
  });

  it.each(DRAFT_TAGS)('%s seçilince <html lang> değeri aynı etiket olur', (tag) => {
    expect(documentLanguageFromLocale(tag).lang).toBe(tag);
  });
});

describe('CW-P50-A Fransızcada soru işaretinden önce dar bölünmez boşluk vardır', () => {
  it('fr-FR dilinde soru cümlesi dar bölünmez boşlukla biter', () => {
    const text = translate('fr-FR', 'tourDemo.step.intro.body');
    expect(text).toContain(`${NNBSP}?`);
  });

  it('fr-FR kataloğunda her ? ve ! işaretinden önce dar bölünmez boşluk vardır', () => {
    for (const [key, message] of Object.entries(draft('fr-FR').messages)) {
      for (const match of message.matchAll(/[?!]/g)) {
        const before = message[(match.index ?? 0) - 1];
        expect(before, `fr-FR: ${key}`).toBe(NNBSP);
      }
    }
  });

  it('kaynak katalogda bir soru cümlesi vardır', () => {
    expect(enGB['tourDemo.step.intro.body']).toMatch(/\?/);
  });
});

describe('resmî hitap', () => {
  it.each([
    ['de-DE', ['Sie', 'Ihnen', 'Ihr'], ['du', 'dich', 'dir', 'dein', 'deine', 'deinen']],
    ['fr-FR', ['vous', 'votre'], ['tu', 'toi', 'ton', 'ta', 'tes', 'te']],
    ['it-IT', ['Lei', 'Le', 'Sua'], ['tu', 'ti', 'tuo', 'tua', 'tuoi', 'tue']],
    ['es-ES', ['usted', 'su', 'sus'], ['tú', 'tu', 'tus', 'te', 'ti']],
  ] as const)('%s resmî hitap kullanır', (tag, formal, informal) => {
    // Words are split on every non-letter character, so accented letters stay inside a word.
    const words = new Set(allText(tag).split(/[^\p{L}]+/u));
    expect(
      formal.some((word) => words.has(word)),
      `${tag}: resmî hitap yok`,
    ).toBe(true);
    const lower = new Set([...words].map((word) => word.toLocaleLowerCase(tag)));
    expect(informal.filter((word) => lower.has(word))).toEqual([]);
  });

  it('README hitap kuralını yazar', () => {
    const readme = readFileSync(join(import.meta.dirname, 'README.md'), 'utf8');
    for (const word of ['`Sie`', '`vous`', '`Lei`', '`usted`', 'machine-draft'])
      expect(readme).toContain(word);
  });
});
