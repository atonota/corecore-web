/**
 * Pseudo locale (IC-15, AJA-4042). A pseudo locale is an artificial language for finding untranslated text.
 * It changes the letters, makes the text longer and puts markers around every message.
 * Text that is embedded in a component stays unchanged, so it stands out and the check finds it.
 *
 * The pseudo catalogues are generated from the source catalogue (`en-GB`). They are not written by hand
 * and they are not a product language. The pseudo locale opens only in the test build (`--mode e2e`).
 *
 * This file has no imports. Browser tests import it directly.
 */

export type PseudoKind = 'ltr' | 'rtl';

export interface PseudoLocale {
  /** Language tag written to `<html lang>`. The region is a private-use code, so no real locale matches. */
  readonly tag: string;
  readonly dir: 'ltr' | 'rtl';
  readonly kind: PseudoKind;
}

/** The two pseudo locales: one left-to-right with accents, one right-to-left. */
export const PSEUDO_LOCALES = {
  ltr: { tag: 'en-XA', dir: 'ltr', kind: 'ltr' },
  rtl: { tag: 'ar-XB', dir: 'rtl', kind: 'rtl' },
} as const satisfies Record<PseudoKind, PseudoLocale>;

/** Markers around every pseudo message. Text without them did not come from the catalogue. */
export const PSEUDO_MARKERS = { open: '⟦', close: '⟧' } as const;

/** Query string name that turns the pseudo locale on. Example: `?pseudo=en-XA`. `off` turns it off. */
export const PSEUDO_PARAM = 'pseudo';

/** Session storage key. The choice survives navigation inside the tab. */
export const PSEUDO_STORAGE_KEY = 'atonota.pseudo-locale';

/** The only build mode that opens the pseudo locale. Same mode as the demo pages (`demo-mode.ts`). */
const PSEUDO_MODE = 'e2e';

/** Right-to-left override and its end mark. Latin letters between them are drawn right to left. */
const RLO = '‮';
const PDF = '‬';

/**
 * Share of extra length (CW-P22). Translations are often 35 to 45 per cent longer than English.
 * A text of 10 or more letters grows inside this band. Markers and direction marks are not counted.
 * A shorter text cannot hit the band in whole letters. It grows by a space and at least one letter.
 */
export const PSEUDO_EXPANSION = { min: 0.35, max: 0.45 } as const;
const EXPANSION = (PSEUDO_EXPANSION.min + PSEUDO_EXPANSION.max) / 2;
const PADDING_WORDS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const PADDING_SOURCE = PADDING_WORDS.join(' ');

const PLAIN = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
const ACCENTED = 'àƀçđéƒĝĥîĵķļḿñöþɋŕšţûṽŵẋýžÀƁÇĐÉƑĜĤÎĴĶĻḾÑÖÞɊŔŠŢÛṼŴẊÝŽ';
const LETTERS = new Map([...PLAIN].map((char, index) => [char, [...ACCENTED][index] ?? char]));

function accent(text: string): string {
  return [...text].map((char) => LETTERS.get(char) ?? char).join('');
}

/**
 * Padding for a text of the given length. The space before the padding counts as extra length.
 * Example: a text of 15 letters gets 6 extra characters: a space and `one t`... ending in a letter.
 */
function padding(length: number): string {
  const extra = Math.max(2, Math.round(length * EXPANSION));
  const size = extra - 1;
  let out = '';
  while (out.length < size) out += `${out ? ' ' : ''}${PADDING_SOURCE}`;
  out = out.slice(0, size);
  // The padding never ends with a space: the last space becomes a letter.
  return out.endsWith(' ') ? `${out.slice(0, -1)}o` : out;
}

/**
 * Splits an ICU message into text and syntax. Text is at an even brace depth; syntax is at an odd depth.
 * Example: in `{count, plural, one {# row} other {# rows}}` only ` row` and ` rows` are text.
 * `#` inside a plural form is the number; it is syntax too.
 */
function mapText(message: string, map: (text: string) => string): { out: string; length: number } {
  let out = '';
  let run = '';
  let depth = 0;
  let length = 0;
  let longestNested = 0;
  const flush = () => {
    if (run) {
      out += map(run);
      if (depth === 0) length += run.length;
      else longestNested = Math.max(longestNested, run.length);
    }
    run = '';
  };
  for (const char of message) {
    const isText = depth % 2 === 0;
    if (char === '{' || char === '}' || (char === '#' && isText && depth > 0)) {
      if (isText) flush();
      if (char === '{') depth += 1;
      if (char === '}') depth -= 1;
      out += char;
    } else if (isText) run += char;
    else out += char;
  }
  flush();
  return { out, length: length + longestNested };
}

/**
 * Turns a source message into a pseudo message. Variables, plural forms and `#` stay as they are.
 * Example: `Save` becomes `⟦Šàṽé ö⟧` and `Search the menu` becomes `⟦Šéàŕçĥ ţĥé ḿéñû öñé ţ⟧`.
 * lang-ok: accented pseudo text sample, not Turkish.
 */
export function pseudoMessage(message: string, kind: PseudoKind): string {
  const wrap = (text: string) => {
    const changed = accent(text);
    // Spaces stay outside the override, so plural syntax such as `{# row}` keeps its spacing.
    if (kind !== 'rtl' || !changed.trim()) return changed;
    return changed.replace(/^(\s*)([\s\S]*?)(\s*)$/, `$1${RLO}$2${PDF}$3`);
  };
  const { out, length } = mapText(message, wrap);
  return `${PSEUDO_MARKERS.open}${out} ${wrap(padding(length))}${PSEUDO_MARKERS.close}`;
}

/** Generates a pseudo catalogue from the source catalogue. Every key of the source is kept. */
export function pseudoCatalog<K extends string>(
  source: Readonly<Record<K, string>>,
  kind: PseudoKind,
): Readonly<Record<K, string>> {
  return Object.fromEntries(
    Object.entries<string>(source).map(([key, message]) => [key, pseudoMessage(message, kind)]),
  ) as Record<K, string>;
}

const BIDI_CONTROLS = /[‎‏‪-‮⁦-⁩]/g;

const LETTER = /\p{L}/u;

/**
 * True when a letter stands outside every marker pair, or when a marker has no partner.
 * Markers can nest: a variable value can be another pseudo message.
 * Example: `⟦À one⟧ Save ⟦Ɓ one⟧` is true, because `Save` is outside the markers.
 */
function hasUnmarkedLetter(text: string): boolean {
  let depth = 0;
  for (const char of text) {
    if (char === PSEUDO_MARKERS.open) depth += 1;
    else if (char === PSEUDO_MARKERS.close) {
      depth -= 1;
      if (depth < 0) return true;
    } else if (depth === 0 && LETTER.test(char)) return true;
  }
  return depth !== 0;
}

/**
 * Finds text that did not come from the catalogue. Input is the visible text of a page in a pseudo locale.
 * Every letter must stand inside a marker pair. Text without letters is not a message.
 * Example: `['⟦Šàṽé one⟧', 'Save', '⟦À one⟧ Save ⟦Ɓ one⟧', '12']`
 * returns the second and third text.
 */
export function findEmbeddedText(texts: readonly string[]): string[] {
  const embedded: string[] = [];
  for (const raw of texts) {
    const text = raw.replace(BIDI_CONTROLS, '').trim();
    if (!LETTER.test(text)) continue;
    if (hasUnmarkedLetter(text)) embedded.push(raw.trim());
  }
  return embedded;
}

interface ChoiceStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/**
 * Reads the pseudo locale choice. Outside the test build the answer is always `null`.
 * The query string wins and is saved. Without a query string the saved choice applies.
 */
export function readPseudoChoice(input: {
  mode: string | undefined;
  search: string;
  storage: ChoiceStorage;
}): PseudoLocale | null {
  if (input.mode !== PSEUDO_MODE) return null;
  const asked = new URLSearchParams(input.search).get(PSEUDO_PARAM);
  if (asked !== null) input.storage.setItem(PSEUDO_STORAGE_KEY, asked);
  const tag = asked ?? input.storage.getItem(PSEUDO_STORAGE_KEY);
  return Object.values(PSEUDO_LOCALES).find((locale) => locale.tag === tag) ?? null;
}

/** Writes the pseudo locale to the page root: `lang` and `dir` (IC-14). */
export function applyPseudoDocument(doc: Document, locale: PseudoLocale): void {
  doc.documentElement.lang = locale.tag;
  doc.documentElement.dir = locale.dir;
}
