/**
 * ICU MessageFormat subset (G-73, IC-10, IC-11).
 *
 * Supported syntax:
 * - Named variable: `{name}`. A positional variable (`{0}`) is not accepted.
 * - Plural: `{count, plural, =0 {...} one {...} few {...} other {...}}`. `other` is required.
 *   An exact number (`=0`) comes before the category. `Intl.PluralRules` picks the category.
 *   `#` inside a form writes the number in the language's number format.
 *
 * A message is a full sentence. Sentences are not built from parts.
 * No new translation library is added; this file stays in-house and small.
 */

export type MessageValues = Readonly<Record<string, string | number>>;

export class MessageFormatError extends Error {
  constructor(message: string, source: string) {
    super(`${message}: ${source}`);
    this.name = 'MessageFormatError';
  }
}

type Part =
  | { kind: 'text'; text: string }
  | { kind: 'arg'; name: string }
  | { kind: 'pound' }
  | { kind: 'plural'; name: string; forms: ReadonlyMap<string, Part[]> };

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

  /** When `inPlural` is true, `#` marks the number and `}` closes the form. */
  function readParts(inPlural: boolean): Part[] {
    const parts: Part[] = [];
    let text = '';
    const flush = () => {
      if (text) parts.push({ kind: 'text', text });
      text = '';
    };
    while (at < source.length) {
      const char = source[at];
      if (char === '}') {
        if (!inPlural) fail('fazla kapanan ayraç');
        break;
      }
      if (char === '#' && inPlural) {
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
    if (type !== 'plural') fail(`desteklenmeyen biçim türü "${type}"`);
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
      if (!PLURAL_FORM.test(form)) fail(`geçersiz çoğul biçimi "${form}"`);
      if (forms.has(form)) fail(`tekrarlanan çoğul biçimi "${form}"`);
      expect('{');
      const parts = readParts(true);
      if (source[at] !== '}') fail('kapanmayan ayraç');
      at += 1;
      forms.set(form, parts);
    }
    if (!forms.has('other')) fail('çoğulda "other" biçimi zorunludur');
    return { kind: 'plural', name, forms };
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
 */
export function messageArguments(message: string): string[] {
  const names = new Set<string>();
  const visit = (parts: Part[]) => {
    for (const part of parts) {
      if (part.kind === 'arg') names.add(part.name);
      if (part.kind === 'plural') {
        names.add(part.name);
        for (const form of part.forms.values()) visit(form);
      }
    }
  };
  visit(parseCached(message));
  return [...names];
}

/**
 * Reads the value only from the object's own property. A prototype property is not read.
 * For example, if `{constructor}` is not given, function source text is not shown on screen.
 */
function ownValue(values: MessageValues, name: string): string | number | undefined {
  return Object.hasOwn(values, name) ? values[name] : undefined;
}

function render(locale: string, parts: Part[], values: MessageValues, count?: number): string {
  let out = '';
  for (const part of parts) {
    if (part.kind === 'text') out += part.text;
    else if (part.kind === 'pound')
      out += count === undefined ? '#' : new Intl.NumberFormat(locale).format(count);
    else if (part.kind === 'arg') {
      const value = ownValue(values, part.name);
      out += value === undefined ? `{${part.name}}` : String(value);
    } else {
      // Empty text is not a number. `Number('')` gives zero and would pick the `=0` form.
      const raw = ownValue(values, part.name);
      const value = typeof raw === 'string' && raw.trim() === '' ? Number.NaN : Number(raw);
      if (!Number.isFinite(value)) {
        out += `{${part.name}}`;
        continue;
      }
      const form =
        part.forms.get(`=${value}`) ??
        part.forms.get(new Intl.PluralRules(locale).select(value)) ??
        part.forms.get('other') ??
        [];
      out += render(locale, form, values, value);
    }
  }
  return out;
}

/**
 * Formats a message. `locale` is an `Intl` locale tag. Example: `en-GB`, `tr-TR`, `pl`.
 * A variable without a value stays as `{name}`, so the missing value is visible on screen.
 */
export function formatMessage(locale: string, message: string, values: MessageValues = {}): string {
  return render(locale, parseCached(message), values);
}

export type Catalog<K extends string> = Readonly<Partial<Record<K, string>>>;

/**
 * Builds the `de-CH` variant catalogue from a `de` root catalogue:
 * only entries containing `ß` are stored, rewritten with `ss`.
 */
export function swissGermanCatalog<K extends string>(base: Catalog<K>): Catalog<K> {
  const diff: Partial<Record<K, string>> = {};
  for (const [key, value] of Object.entries(base)) {
    if (typeof value === 'string' && value.includes('ß')) {
      diff[key as K] = value.replaceAll('ß', 'ss');
    }
  }
  return diff;
}

/**
 * Ordered catalogue lookup chain: full locale tag, root language, then source (`en-GB`).
 * Example: `fr-CA` -> [`fr-CA`, `fr`, `en-GB`].
 */
export function fallbackCatalogChain(locale: string, source: string): string[] {
  const trimmed = locale.trim().replace(/_/g, '-');
  if (!trimmed) return [source];
  const [rawRoot = '', ...rest] = trimmed.split('-').filter(Boolean);
  const root = rawRoot.toLowerCase();
  const canonical = rest.length
    ? `${root}-${rest.map((part) => (part.length === 2 ? part.toUpperCase() : part)).join('-')}`
    : root;
  return canonical === source ? [source] : [...new Set([trimmed, canonical, root, source])];
}

/**
 * Builds a translator from a set of catalogues.
 * A message is looked up in order: full locale tag, root language, then source catalogue (`en-GB`).
 * If the key is missing everywhere, the key itself is shown.
 *
 * A broken message does not crash the screen. If the translation cannot be parsed,
 * the next catalogue in the fallback chain is tried. If the source text cannot be parsed either,
 * the key is shown. The catalogue test catches broken messages before the build (catalog.test.ts).
 * `formatMessage` itself still throws.
 */
export function createTranslator<K extends string>(options: {
  source: string;
  catalogs: Readonly<Record<string, Catalog<K>>>;
}): (locale: string, key: K, values?: MessageValues) => string {
  const { source, catalogs } = options;
  const sourceRoot = (source.split(/[-_]/)[0] ?? '').toLowerCase();
  return (locale, key, values = {}) => {
    const chain = fallbackCatalogChain(locale, source);
    const localeRoot = (locale.trim().split(/[-_]/)[0] ?? '').toLowerCase();
    for (const candidate of chain) {
      const message: unknown = catalogs[candidate]?.[key];
      // A newer catalogue may carry a value shape this client does not know. Only text is a message.
      if (typeof message !== 'string') continue;
      const formatTag = candidate === source && localeRoot !== sourceRoot ? source : candidate;
      try {
        return formatMessage(formatTag, message, values);
      } catch (error) {
        if (!(error instanceof MessageFormatError)) throw error;
      }
    }
    return key;
  };
}
