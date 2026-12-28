/**
 * Finds Turkish words in text that must be English. Shared by the unit test, the source test and the
 * browser test of the shell language.
 *
 * Three rules find a word:
 * 1. It has a letter that English does not use. Example: "Menüyü".
 * 2. It is in the fixed list. These short shell words have no Turkish letter. Example: "Kip", "Ara".
 * 3. It is in the Turkish catalogue and in no English catalogue text. New texts join by themselves.
 */
import { enGB } from '../../src/app/locale/messages/en-GB';
import { tr } from '../../src/app/locale/messages/tr';

const TURKISH_LETTER = /[çğıöşüâîûÇĞİÖŞÜ]/;

/** Shell words without a Turkish letter. They stay here even if the catalogue changes. */
const PLAIN_WORDS =
  'alan alt ana ara arama asistan aç azalt belge beklemede bekleyenler bilgi bitir bu canli dar destek ' +
  'deneme ekle ertele filtre geri gezinme ileri kapat kaydet kaynak kip kiracı komut konu konum ' +
  'koyu kullan liste mod modu niyet onay onayla ortam reddet rapor sayfa sil sistem son sonraki sonra sor ' +
  'tablo tamam taslak tema temizle tur turu tutar uygulama vazgec yap yeni yeniden yok';

/** Spelled the same in both languages. The English word is common on screen, so it does not count. */
const SHARED_SPELLING = ['size'];

const words = (text: string) => text.match(/\p{L}+/gu) ?? [];
const lower = (word: string) => word.toLocaleLowerCase('tr');

/** The message syntax is not screen text: variable names, `plural`, `one`, `other`. */
const withoutSyntax = (message: string) =>
  message
    .replace(/\{\w+,\s*(?:plural|select|selectordinal),/g, ' ')
    .replace(/\b(?:zero|one|two|few|many|other|male|female)\s*\{/g, ' ')
    .replace(/\{\w+(?:,\s*list)?\}/g, ' ');

const english = new Set([
  ...SHARED_SPELLING,
  ...Object.values(enGB).flatMap((text) => words(withoutSyntax(text)).map((word) => lower(word))),
]);
const turkish = new Set([
  ...PLAIN_WORDS.split(' '),
  ...Object.values(tr)
    .flatMap((text) => words(withoutSyntax(text)).map((word) => lower(word)))
    // Two letters are too few to tell the languages apart. Example: "on" is ten and also a preposition.
    .filter((word) => word.length > 2 && !english.has(word)),
]);

/** Returns the Turkish words of a text, in reading order. An English text returns an empty list. */
export function turkishWords(text: string): string[] {
  return words(text).filter((word) => TURKISH_LETTER.test(word) || turkish.has(lower(word)));
}

/** Attributes that are shown on screen or read by a screen reader. */
export const TEXT_ATTRIBUTES = [
  'aria-label',
  'aria-description',
  'aria-roledescription',
  'aria-valuetext',
  'title',
  'placeholder',
  'alt',
] as const;

/**
 * Collects the texts and text attributes under an element. Runs in jsdom and inside a browser page,
 * so it uses nothing from outside its own body.
 * Text inside another `lang` is skipped: the language list writes "Türkçe" in Turkish on purpose.
 */
export function collectTexts(root: Element, attributes: readonly string[]): string[] {
  const found: string[] = [];
  const foreign = (element: Element | null) => {
    const owner = element?.closest('[lang]');
    return Boolean(owner && owner !== owner.ownerDocument.documentElement);
  };
  for (const element of [root, ...Array.from(root.querySelectorAll('*'))]) {
    if (element.closest('script, style') || foreign(element)) continue;
    for (const name of attributes) {
      const value = element.getAttribute(name);
      if (value?.trim()) found.push(value.trim());
    }
    for (const node of Array.from(element.childNodes)) {
      const value = node.nodeType === 3 ? (node.textContent ?? '').trim() : '';
      if (value) found.push(value);
    }
  }
  return found;
}
