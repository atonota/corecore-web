import { foldText } from '../text';

/**
 * Tenant terminology overrides (CC-P304, CW-P19).
 *
 * Each override replaces a product term (`source_text`) with the tenant's preferred term
 * (`translated_text`) in the current UI language. Overrides sit at the top of the catalogue
 * stack, above the server's versioned catalogue bundle and the bundled fallback catalogue.
 * Critical UI messages are excluded by the catalogue translator so sign-in, error and payment
 * notices keep their verified product copy.
 */

export interface TermOverride {
  readonly source_text: string;
  readonly context?: string | null | undefined;
  readonly translated_text: string;
}

export interface TenantTerms {
  readonly language: string;
  readonly version: string;
  readonly overrides: readonly TermOverride[];
}

const MAX_TERM_LENGTH = 140;
const UNSAFE_HTML_CHARS = /[<>]/;
const SINGLE_WORD = /^\p{L}+$/u;
const TURKISH_BACK_VOWELS = /[aıouAIOU]/u;
const TURKISH_ANY_VOWEL = /[aeıioöuüAEIİOÖUÜ]/gu;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Reads and validates `bootstrap.terms` (CC-P304).
 * Returns `null` when the server sends no terms or when the envelope is malformed.
 * Malformed entries are skipped and reported via `onError` without crashing the screen.
 */
export function readBootTerms(
  bootstrap: unknown,
  onError?: (reason: string) => void,
): TenantTerms | null {
  if (!isPlainRecord(bootstrap) || bootstrap.terms === undefined || bootstrap.terms === null) {
    return null;
  }
  const raw = bootstrap.terms;
  if (!isPlainRecord(raw)) {
    onError?.('terms_not_an_object');
    return null;
  }
  const language = typeof raw.language === 'string' ? raw.language.trim() : '';
  const version =
    typeof raw.version === 'string'
      ? raw.version.trim()
      : typeof raw.version === 'number' && Number.isFinite(raw.version)
        ? String(raw.version)
        : '';
  if (!language || !version || !Array.isArray(raw.overrides)) {
    onError?.('terms_invalid_envelope');
    return null;
  }
  const overrides: TermOverride[] = [];
  for (const item of raw.overrides) {
    if (!isPlainRecord(item)) {
      onError?.('term_override_not_an_object');
      continue;
    }
    const sourceText = typeof item.source_text === 'string' ? item.source_text.trim() : '';
    const translatedText =
      typeof item.translated_text === 'string' ? item.translated_text.trim() : '';
    const rawContext = item.context;
    const contextOk =
      rawContext === undefined || rawContext === null || typeof rawContext === 'string';
    if (
      !sourceText ||
      !translatedText ||
      sourceText.length > MAX_TERM_LENGTH ||
      translatedText.length > MAX_TERM_LENGTH ||
      UNSAFE_HTML_CHARS.test(translatedText) ||
      !contextOk
    ) {
      onError?.('term_override_invalid_entry');
      continue;
    }
    const normalizedContext =
      typeof rawContext === 'string' && rawContext.trim() !== '' ? rawContext.trim() : null;
    overrides.push({
      source_text: sourceText,
      context: normalizedContext,
      translated_text: translatedText,
    });
  }
  return { language, version, overrides };
}

function upperText(value: string, intl: string): string {
  return value.toLocaleUpperCase(intl);
}

function capitalizeFirst(value: string, intl: string): string {
  if (!value) return value;
  const [first = '', ...rest] = [...value];
  return upperText(first, intl) + rest.join('');
}

function lowercaseFirst(value: string, intl: string): string {
  if (!value) return value;
  const chars = [...value];
  // Preserve multi-letter all-caps acronyms such as "VIP".
  if (chars.length >= 2 && value === upperText(value, intl) && value !== foldText(value, intl)) {
    return value;
  }
  const [first = '', ...rest] = chars;
  return foldText(first, intl) + rest.join('');
}

function matchCase(sample: string, replacement: string, intl: string): string {
  if (!sample || !replacement) return replacement;
  const chars = [...sample];
  const upperSample = upperText(sample, intl);
  const lowerSample = foldText(sample, intl);
  if (chars.length >= 2 && sample === upperSample && sample !== lowerSample) {
    return upperText(replacement, intl);
  }
  const first = chars[0] ?? '';
  const firstUpper = upperText(first, intl);
  const firstLower = foldText(first, intl);
  if (first === firstUpper && first !== firstLower) {
    return capitalizeFirst(replacement, intl);
  }
  if (first === firstLower && first !== firstUpper) {
    return lowercaseFirst(replacement, intl);
  }
  return replacement;
}

export function englishPluralOf(singular: string): string {
  if (!singular) return singular;
  if (/[^aeiouAEIOU]y$/.test(singular)) {
    return `${singular.slice(0, -1)}ies`;
  }
  if (/(?:s|x|z|ch|sh)$/i.test(singular)) {
    return `${singular}es`;
  }
  return `${singular}s`;
}

function englishSingularOf(word: string): string | null {
  if (word.length > 3 && /ies$/i.test(word)) {
    return `${word.slice(0, -3)}y`;
  }
  if (word.length > 3 && /(?:ses|xes|zes|ches|shes)$/i.test(word)) {
    return word.slice(0, -2);
  }
  if (word.length > 2 && /s$/i.test(word) && !/ss$/i.test(word)) {
    return word.slice(0, -1);
  }
  return null;
}

export function turkishPluralOf(singular: string): string {
  if (!singular) return singular;
  const vowels = [...singular.matchAll(TURKISH_ANY_VOWEL)].map((m) => m[0]);
  const lastVowel = vowels.at(-1) ?? 'e';
  const suffix = TURKISH_BACK_VOWELS.test(lastVowel) ? 'lar' : 'ler';
  return `${singular}${suffix}`;
}

function turkishSingularOf(word: string, intl: string): string | null {
  const folded = foldText(word, intl);
  if (folded.length > 4 && (folded.endsWith('ler') || folded.endsWith('lar'))) {
    return word.slice(0, -3);
  }
  return null;
}

const glossaryCache = new WeakMap<
  object,
  WeakMap<object, Map<string, ReadonlyMap<string, string>>>
>();

/**
 * Derives a single-word glossary from an English source record and a localized record.
 * This allows an English `source_text` override from Frappe `Translation` (such as `Customer`)
 * to replace the corresponding localized singular and plural product noun as well.
 */
export function deriveBilingualGlossary(
  englishSource: Readonly<Record<string, string>>,
  localizedTarget: Readonly<Record<string, string>>,
  intl: string,
): ReadonlyMap<string, string> {
  if (englishSource === localizedTarget) return new Map();
  let byTarget = glossaryCache.get(englishSource);
  if (!byTarget) {
    byTarget = new WeakMap();
    glossaryCache.set(englishSource, byTarget);
  }
  let byIntl = byTarget.get(localizedTarget);
  if (!byIntl) {
    byIntl = new Map();
    byTarget.set(localizedTarget, byIntl);
  }
  const existing = byIntl.get(intl);
  if (existing) return existing;

  const map = new Map<string, string>();
  for (const [key, enVal] of Object.entries(englishSource)) {
    const targetVal = localizedTarget[key];
    if (typeof enVal !== 'string' || typeof targetVal !== 'string') continue;
    const enTrim = enVal.trim();
    const targetTrim = targetVal.trim();
    if (!SINGLE_WORD.test(enTrim) || !SINGLE_WORD.test(targetTrim)) continue;
    const enFolded = foldText(enTrim, intl);
    if (!map.has(enFolded)) {
      map.set(enFolded, targetTrim);
    }
    const enSingular = englishSingularOf(enTrim);
    const targetSingular = turkishSingularOf(targetTrim, intl);
    if (enSingular && targetSingular) {
      const singularKey = foldText(enSingular, intl);
      if (!map.has(singularKey)) {
        map.set(singularKey, targetSingular);
      }
    }
  }
  byIntl.set(intl, map);
  return map;
}

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function caseVariants(word: string, intl: string): string[] {
  const variants = new Set<string>([
    word,
    foldText(word, intl),
    upperText(word, intl),
    capitalizeFirst(foldText(word, intl), intl),
  ]);
  return [...variants].filter(Boolean).sort((a, b) => b.length - a.length);
}

function replaceSingleWordTerm(
  input: string,
  sourceTerm: string,
  replacementTerm: string,
  intl: string,
): string {
  const bases = caseVariants(sourceTerm, intl).map(escapeRegExp).join('|');
  const suffixes = ['ler', 'lar', 'LER', 'LAR', 'es', 'ES', 's', 'S'].join('|');
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])(${bases})(${suffixes})?(?![\\p{L}\\p{N}])`, 'gu');
  return input.replace(pattern, (fullMatch, matchedBase: string, suffix?: string) => {
    if (!suffix) {
      return matchCase(matchedBase, replacementTerm, intl);
    }
    const foldedSuffix = foldText(suffix, intl);
    const plural =
      foldedSuffix === 'ler' || foldedSuffix === 'lar'
        ? turkishPluralOf(replacementTerm)
        : englishPluralOf(replacementTerm);
    return matchCase(fullMatch, plural, intl);
  });
}

function replacePhraseTerm(
  input: string,
  sourcePhrase: string,
  replacementPhrase: string,
  intl: string,
): string {
  const variants = caseVariants(sourcePhrase, intl).map(escapeRegExp).join('|');
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])(${variants})(?![\\p{L}\\p{N}])`, 'gu');
  return input.replace(pattern, (matched) => matchCase(matched, replacementPhrase, intl));
}

function applicableOverrides(
  terms: TenantTerms,
  context: string | null | undefined,
  intl: string,
): TermOverride[] {
  const wantedContext = context ? foldText(context, intl) : null;
  const specific: TermOverride[] = [];
  const global: TermOverride[] = [];
  for (const item of terms.overrides) {
    if (!item.context) {
      global.push(item);
    } else if (wantedContext && foldText(item.context, intl) === wantedContext) {
      specific.push(item);
    }
  }
  return [...specific, ...global];
}

export interface ApplyTermsOptions {
  readonly terms: TenantTerms | null | undefined;
  readonly intl: string;
  readonly context?: string | null | undefined;
  readonly sourceText?: string | undefined;
  readonly glossary?: ReadonlyMap<string, string> | undefined;
}

/**
 * Applies active tenant terminology overrides to a display string.
 * Never returns blank text when the input itself is non-empty.
 */
export function applyTenantTerms(text: string, options: ApplyTermsOptions): string {
  const { terms, intl, context, sourceText, glossary } = options;
  if (!terms || terms.overrides.length === 0 || !text) return text;
  const overrides = applicableOverrides(terms, context, intl);
  if (overrides.length === 0) return text;

  const isTurkish = foldText(intl, intl).startsWith('tr');

  // Direct whole-message match against `sourceText` (when known) or `text`.
  for (const item of overrides) {
    const foldedOverrideSource = foldText(item.source_text, intl);
    if (sourceText && foldText(sourceText.trim(), intl) === foldedOverrideSource) {
      const candidate = matchCase(text, item.translated_text, intl);
      return candidate.trim() ? candidate : text;
    }
    if (
      sourceText &&
      SINGLE_WORD.test(item.source_text) &&
      foldText(sourceText.trim(), intl) === foldText(englishPluralOf(item.source_text), intl)
    ) {
      const plural = isTurkish
        ? turkishPluralOf(item.translated_text)
        : englishPluralOf(item.translated_text);
      const candidate = matchCase(text, plural, intl);
      return candidate.trim() ? candidate : text;
    }
    if (foldText(text.trim(), intl) === foldedOverrideSource) {
      const candidate = matchCase(text, item.translated_text, intl);
      return candidate.trim() ? candidate : text;
    }
  }

  let out = text;
  for (const item of overrides) {
    const candidates = [item.source_text];
    const localizedStem = glossary?.get(foldText(item.source_text, intl));
    if (localizedStem && foldText(localizedStem, intl) !== foldText(item.source_text, intl)) {
      candidates.push(localizedStem);
    }
    for (const sourceCandidate of candidates) {
      out = SINGLE_WORD.test(sourceCandidate)
        ? replaceSingleWordTerm(out, sourceCandidate, item.translated_text, intl)
        : replacePhraseTerm(out, sourceCandidate, item.translated_text, intl);
    }
  }

  return out.trim() ? out : text;
}

/**
 * Applies active tenant terminology overrides across a dictionary of localized strings,
 * using the paired English dictionary to resolve English `source_text` stems in non-English UIs.
 */
export function applyTermsToRecord<T extends Record<string, unknown>>(
  targetRecord: T,
  englishSourceRecord: Readonly<Record<string, unknown>>,
  terms: TenantTerms | null | undefined,
  intl: string,
  context?: string | null,
): T {
  if (!terms || terms.overrides.length === 0) return targetRecord;
  const glossary = deriveBilingualGlossary(
    englishSourceRecord as Readonly<Record<string, string>>,
    targetRecord as Readonly<Record<string, string>>,
    intl,
  );
  let changed = false;
  const next: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(targetRecord)) {
    if (typeof value !== 'string') {
      next[key] = value;
      continue;
    }
    const sourceVal = englishSourceRecord[key];
    const replaced = applyTenantTerms(value, {
      terms,
      intl,
      context,
      ...(typeof sourceVal === 'string' ? { sourceText: sourceVal } : {}),
      glossary,
    });
    if (replaced !== value) changed = true;
    next[key] = replaced;
  }
  return changed ? (next as T) : targetRecord;
}
