/**
 * ICU MessageFormat subset (G-73, IC-10, IC-11).
 *
 * Supported syntax:
 * - Named variable: `{name}`. A positional variable (`{0}`) is not accepted.
 * - Plural: `{count, plural, =0 {...} one {...} few {...} other {...}}`. `other` is required.
 *   An exact number (`=0`) comes before the category. `Intl.PluralRules` picks the category.
 *   `#` inside a form writes the number in the format of the user's country, or of the language without one.
 *
 * - Ordinal: `{n, selectordinal, one {#st} other {#th}}` uses ordinal categories.
 * - Select: `{gender, select, female {She} other {They}}` defaults to the required neutral form.
 * - List: `{items, list}` joins strings with the locale's conjunction.
 *
 * A message is a full sentence. Sentences are not built from parts.
 * No new translation library is added; this file stays in-house and small.
 */

import { writeActiveNumber } from '../number-format';

export type MessageValues = Readonly<Record<string, string | number | readonly string[]>>;

export class MessageFormatError extends Error {
  constructor(message: string, source: string) {
    super(`${message}: ${source}`);
    this.name = 'MessageFormatError';
  }
}

type Part =
  | { kind: 'text'; text: string }
  | { kind: 'arg'; name: string }
  | { kind: 'list'; name: string }
  | { kind: 'pound' }
  | {
      kind: 'plural' | 'selectordinal' | 'select';
      name: string;
      forms: ReadonlyMap<string, Part[]>;
    };

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const PLURAL_FORM = /^(?:=\d+|zero|one|two|few|many|other)$/;

function parse(source: string): Part[] {
  let at = 0;

  function fail(reason: string): never {
    throw new MessageFormatError(reason, source);
  }

  function skipSpace() {
    while (at < source.length && /\s/.test(source[at] ?? '')) at += 1;
  }

  function readWord(): string {
    skipSpace();
    const start = at;
    while (at < source.length && !/[\s,{}]/.test(source[at] ?? '')) at += 1;
    return source.slice(start, at);
  }

  function expect(char: string) {
    skipSpace();
    if (source[at] !== char) fail(`"${char}" bekleniyordu`);
    at += 1;
  }

  /** A form ends at `}`. Only a surrounding numeric choice gives `#` a value. */
  function readParts(inForm: boolean): Part[] {
    const parts: Part[] = [];
    let text = '';
    const flush = () => {
      if (text) parts.push({ kind: 'text', text });
      text = '';
    };
    while (at < source.length) {
      const char = source[at];
      if (char === '}') {
        if (!inForm) fail('fazla kapanan ayraç');
        break;
      }
      if (char === '#' && inForm) {
        flush();
        parts.push({ kind: 'pound' });
        at += 1;
        continue;
      }
      if (char === '{') {
        flush();
        at += 1;
        parts.push(readArgument());
        continue;
      }
      text += char;
      at += 1;
    }
    flush();
    return parts;
  }

  function readArgument(): Part {
    const name = readWord();
    if (/^\d+$/.test(name)) fail('değişkenin adı olmalı, sıra numarası kabul edilmez');
    if (!NAME.test(name)) fail('geçersiz değişken adı');
    skipSpace();
    if (source[at] === '}') {
      at += 1;
      return { kind: 'arg', name };
    }
    expect(',');
    const type = readWord();
    if (type === 'list') {
      expect('}');
      return { kind: 'list', name };
    }
    if (type !== 'plural' && type !== 'select' && type !== 'selectordinal')
      fail(`desteklenmeyen biçim türü "${type}"`);
    expect(',');
    const forms = new Map<string, Part[]>();
    for (;;) {
      skipSpace();
      if (at >= source.length) fail('kapanmayan ayraç');
      if (source[at] === '}') {
        at += 1;
        break;
      }
      const form = readWord();
      if (!(type === 'select' ? NAME : PLURAL_FORM).test(form)) fail(`geçersiz biçim "${form}"`);
      if (forms.has(form)) fail(`tekrarlanan biçim "${form}"`);
      expect('{');
      const parts = readParts(true);
      if (source[at] !== '}') fail('kapanmayan ayraç');
      at += 1;
      forms.set(form, parts);
    }
    if (!forms.has('other')) fail('"other" biçimi zorunludur');
    return { kind: type, name, forms };
  }

  const parts = readParts(false);
  if (at < source.length) fail('kapanmayan ayraç');
  return parts;
}

const parsed = new Map<string, Part[]>();

function parseCached(message: string): Part[] {
  let parts = parsed.get(message);
  if (!parts) {
    parts = parse(message);
    parsed.set(message, parts);
  }
  return parts;
}

/**
 * Names of the variables in a message.
 * The catalogue check compares a translation's variables with the source.
 * `withKind` adds the variable kind (`arg`, `plural`, `select`...), so a lost plural form also differs.
 */
export function messageArguments(message: string, withKind = false): string[] {
  const names = new Set<string>();
  const visit = (parts: Part[]) => {
    for (const part of parts) {
      if ('name' in part) names.add(withKind ? `${part.name} ${part.kind}` : part.name);
      if ('forms' in part) {
        for (const form of part.forms.values()) visit(form);
      }
    }
  };
  visit(parseCached(message));
  return [...names];
}

/**
 * Length of the longest text a message can show, in characters (code points).
 * Each plural form is measured and the longest wins. Variables and `#` are not counted,
 * because their length is known only at run time. The character limit check uses this (`limits.ts`).
 */
export function longestTextLength(message: string): number {
  const measure = (parts: Part[]): number => {
    let length = 0;
    for (const part of parts) {
      if (part.kind === 'text') length += [...part.text].length;
      else if (part.kind === 'plural')
        length += Math.max(0, ...[...part.forms.values()].map(measure));
    }
    return length;
  };
  return measure(parseCached(message));
}

/**
 * Reads the value only from the object's own property. A prototype property is not read.
 * For example, if `{constructor}` is not given, function source text is not shown on screen.
 */
function ownValue(values: MessageValues, name: string): MessageValues[string] | undefined {
  return Object.hasOwn(values, name) ? values[name] : undefined;
}

function render(
  locale: string,
  parts: Part[],
  values: MessageValues,
  count?: number,
  transformText?: (text: string) => string,
): string {
  let out = '';
  for (const part of parts) {
    if (part.kind === 'text') out += transformText ? transformText(part.text) : part.text;
    else if (part.kind === 'pound')
      out += count === undefined ? '#' : writeActiveNumber(locale, count);
    else {
      const raw = ownValue(values, part.name);
      const missing = `{${part.name}}`;
      if (part.kind === 'arg') {
        out += typeof raw === 'string' || typeof raw === 'number' ? String(raw) : missing;
        continue;
      }
      if (part.kind === 'list') {
        out +=
          Array.isArray(raw) && raw.every((item) => typeof item === 'string')
            ? new Intl.ListFormat(locale).format(raw)
            : missing;
        continue;
      }
      if (part.kind === 'select') {
        const key = typeof raw === 'string' ? raw : 'other';
        out += render(locale, part.forms.get(key) ?? part.forms.get('other') ?? [], values, count);
        continue;
      }
      // Empty strings and arrays must not coerce to zero.
      const value =
        typeof raw === 'number'
          ? raw
          : typeof raw === 'string' && raw.trim()
            ? Number(raw)
            : Number.NaN;
      if (!Number.isFinite(value)) {
        out += missing;
        continue;
      }
      const form =
        part.forms.get(`=${value}`) ??
        part.forms.get(
          new Intl.PluralRules(locale, {
            type: part.kind === 'selectordinal' ? 'ordinal' : 'cardinal',
          }).select(value),
        ) ??
        part.forms.get('other') ??
        [];
      out += render(locale, form, values, value, transformText);
    }
  }
  return out;
}

/**
 * Checks whether a candidate message string is non-empty and parses as valid ICU MessageFormat.
 */
export function validateMessageSyntax(message: string): boolean {
  if (typeof message !== 'string' || message.trim() === '') return false;
  try {
    parseCached(message);
    return true;
  } catch (error) {
    if (error instanceof MessageFormatError) return false;
    throw error;
  }
}

/**
 * Formats a message. `locale` is an `Intl` locale tag. Example: `en-GB`, `tr-TR`, `pl`.
 * A variable without a value stays as `{name}`, so the missing value is visible on screen.
 */
export function formatMessage(
  locale: string,
  message: string,
  values: MessageValues = {},
  transformText?: (text: string) => string,
): string {
  return render(locale, parseCached(message), values, undefined, transformText);
}

export type Catalog<K extends string> = Readonly<Partial<Record<K, string>>>;

/**
 * Builds a translator from a set of catalogues.
 * - Ordinal: `{n, selectordinal, one {#st} other {#th}}` uses ordinal categories.
 * - Select: `{gender, select, female {She} other {They}}` defaults to the required neutral form.
 * - List: `{items, list}` joins strings with the locale's conjunction.
 *
 * A message is looked up first in the requested language.
 * If the translation is missing, the source catalogue text is shown.
 * If the key is missing, the key itself is shown.
 *
 * A broken message does not crash the screen. If the translation cannot be parsed,
 * the source text is shown. If the source text cannot be parsed either, the key is shown.
 * The catalogue test catches broken messages before the build (catalog.test.ts).
 * `formatMessage` itself still throws.
 */
export function createTranslator<K extends string>(options: {
  source: string;
  catalogs: Readonly<Record<string, Catalog<K>>>;
  /**
   * Called when the requested language has no usable text and the source text or the key is shown
   * (CW-P20). Only the language tag and the key are passed. Message values are never passed.
   */
  onFallback?: ((locale: string, key: K) => void) | undefined;
}): (locale: string, key: K, values?: MessageValues) => string {
  const { source, catalogs, onFallback } = options;
  return (locale, key, values = {}) => {
    const candidates: [string, unknown][] = [
      [locale, catalogs[locale]?.[key]],
      [source, catalogs[source]?.[key]],
    ];
    for (const [language, message] of candidates) {
      // A newer catalogue may carry a value shape this client does not know. Only non-empty text is a message.
      if (typeof message !== 'string' || message.trim() === '') continue;
      try {
        const text = formatMessage(language, message, values);
        if (language !== locale) onFallback?.(locale, key);
        return text;
      } catch (error) {
        if (!(error instanceof MessageFormatError)) throw error;
      }
    }
    if (locale !== source) onFallback?.(locale, key);
    return key;
  };
}
