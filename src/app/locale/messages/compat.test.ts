import { describe, expect, it } from 'vitest';

import { createTranslator, type Catalog } from './format-message';

/**
 * Test 6: an old client opens with a new catalogue (AJA-4042).
 * The old client knows three keys. The new catalogue has keys and value shapes the old client does not know.
 */
type OldKey = 'home.title' | 'home.rowCount' | 'home.removed';

const NEW_CATALOGS = {
  'en-GB': {
    'home.title': 'Home',
    'home.rowCount': '{count, plural, one {# row} other {# rows}}',
    // A key added after the old client was released.
    'billing.plan.upgrade': 'Upgrade the plan',
  },
  'tr-TR': {
    // `home.title` is missing in this language.
    // A newer message syntax the old client cannot parse.
    'home.rowCount': '{count, selectordinal, other {#. satır}}',
    'billing.plan.upgrade': 'Planı yükselt',
    // A newer value shape: an object instead of text.
    'home.removed': { text: 'Kaldırıldı', note: 'for translators' },
  },
} as unknown as Readonly<Record<string, Catalog<OldKey>>>;

const translate = createTranslator<OldKey>({ source: 'en-GB', catalogs: NEW_CATALOGS });

describe('test 6: old client with a new catalogue', () => {
  it('an unknown key in the catalogue does not break the known keys', () => {
    expect(translate('en-GB', 'home.title')).toBe('Home');
    expect(translate('en-GB', 'home.rowCount', { count: 2 })).toBe('2 rows');
  });

  it('a missing key shows the en-GB text', () => {
    expect(translate('tr-TR', 'home.title')).toBe('Home');
  });

  it('a message in an unknown syntax shows the en-GB text', () => {
    expect(translate('tr-TR', 'home.rowCount', { count: 2 })).toBe('2 rows');
  });

  it('a value in an unknown shape is never shown as blank text', () => {
    // The key is gone from en-GB too, so the key itself is shown.
    expect(translate('tr-TR', 'home.removed')).toBe('home.removed');
  });

  it('a language without a catalogue shows the en-GB text', () => {
    expect(translate('de-DE', 'home.title')).toBe('Home');
  });

  it('a key the catalogue no longer has shows the key, not an error', () => {
    expect(translate('en-GB', 'home.removed')).toBe('home.removed');
  });
});
