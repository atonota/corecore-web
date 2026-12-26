/**
 * `<html lang>` and `<html dir>` follow the UI language (IC-14, AJA-1364).
 * The tests were written before the code.
 */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import {
  LanguageProvider,
  resolveDocumentLanguage,
  useSetLanguage,
  useTextDirection,
} from './index';
import { PSEUDO_LOCALES } from './messages/pseudo';

const PSEUDO_RTL_TAG = PSEUDO_LOCALES.rtl.tag;
const html = () => document.documentElement;

afterEach(() => {
  html().removeAttribute('lang');
  html().removeAttribute('dir');
  html().removeAttribute('data-locale');
});

describe('resolveDocumentLanguage: dilden lang ve dir', () => {
  it('dil en olunca lang en-GB ve dir ltr olur; :lang(en) eşleşir', () => {
    expect(resolveDocumentLanguage('en')).toEqual({
      locale: 'en-GB',
      language: 'en',
      lang: 'en-GB',
      dir: 'ltr',
    });
  });

  it('dil tr olunca lang tr-TR ve dir ltr olur', () => {
    expect(resolveDocumentLanguage('tr')).toEqual({
      locale: 'tr-TR',
      language: 'tr',
      lang: 'tr-TR',
      dir: 'ltr',
    });
  });

  it('Almanca yerel ayarda katalog İngilizce olduğundan lang en-GB olur (AJA-5773)', () => {
    expect(resolveDocumentLanguage('de-DE')).toEqual({
      locale: 'de-DE',
      language: 'en',
      lang: 'en-GB',
      dir: 'ltr',
    });
  });

  it.each([[undefined], [null], [''], ['   '], ['es']])(
    'dil verisi %j olunca lang en-GB ve dir ltr olur; lang boş kalmaz',
    (raw) => {
      expect(resolveDocumentLanguage(raw)).toEqual({
        locale: 'en-GB',
        language: 'en',
        lang: 'en-GB',
        dir: 'ltr',
      });
    },
  );

  it('sağdan sola sahte dil yalnız izin verilince dir rtl verir', () => {
    expect(resolveDocumentLanguage(PSEUDO_RTL_TAG, { allowPseudo: true })).toEqual({
      locale: 'en-GB',
      language: 'en',
      lang: PSEUDO_RTL_TAG,
      dir: 'rtl',
    });
    // Without permission (production build) the pseudo language falls back to en-GB.
    expect(resolveDocumentLanguage(PSEUDO_RTL_TAG)).toEqual({
      locale: 'en-GB',
      language: 'en',
      lang: 'en-GB',
      dir: 'ltr',
    });
  });
});

function LanguageButtons() {
  const setLanguage = useSetLanguage();
  const dir = useTextDirection();
  return (
    <>
      <output aria-label="Metin yönü">{dir}</output>
      <button type="button" onClick={() => setLanguage('tr')}>
        Türkçe
      </button>
      <button type="button" onClick={() => setLanguage(PSEUDO_RTL_TAG)}>
        Sahte sağdan sola
      </button>
      <button type="button" onClick={() => setLanguage(undefined)}>
        Dil yok
      </button>
    </>
  );
}

describe('LanguageProvider: <html> öğesi dili izler', () => {
  it('ilk çizimde dil verisi yoksa <html lang="en-GB" dir="ltr"> olur', () => {
    render(
      <LanguageProvider>
        <p>içerik</p>
      </LanguageProvider>,
    );
    expect(html().getAttribute('lang')).toBe('en-GB');
    expect(html().getAttribute('dir')).toBe('ltr');
  });

  it.each([
    ['ru-RU', 'ru-RU', 'en-GB'],
    ['fi-FI', 'fi-FI', 'en-GB'],
    ['fr-CA', 'fr-CA', 'en-GB'],
    ['en-US', 'en-GB', 'en-GB'],
    ['tr-TR', 'tr-TR', 'tr-TR'],
  ])('CW-P22: profil %s iken data-locale %s, lang %s olur', (raw, locale, lang) => {
    render(
      <LanguageProvider initialLanguage={raw}>
        <p>içerik</p>
      </LanguageProvider>,
    );
    expect(html().dataset['locale']).toBe(locale);
    expect(html().getAttribute('lang')).toBe(lang);
  });

  it('dil değişince lang ve dir değişir, formdaki yazılmış metin silinmez', async () => {
    const user = userEvent.setup();
    render(
      <LanguageProvider initialLanguage="en" allowPseudo>
        <label>
          Not
          <input type="text" />
        </label>
        <LanguageButtons />
      </LanguageProvider>,
    );
    const input = screen.getByRole('textbox', { name: 'Not' });
    await user.type(input, 'Yarım kalan taslak');
    expect(html().getAttribute('lang')).toBe('en-GB');
    expect(screen.getByRole('status', { name: 'Metin yönü' })).toHaveTextContent('ltr');

    await user.click(screen.getByRole('button', { name: 'Türkçe' }));
    expect(html().getAttribute('lang')).toBe('tr-TR');
    expect(html().getAttribute('dir')).toBe('ltr');
    expect(input).toHaveValue('Yarım kalan taslak');

    await user.click(screen.getByRole('button', { name: 'Sahte sağdan sola' }));
    expect(html().getAttribute('lang')).toBe(PSEUDO_RTL_TAG);
    expect(html().getAttribute('dir')).toBe('rtl');
    expect(screen.getByRole('status', { name: 'Metin yönü' })).toHaveTextContent('rtl');
    expect(screen.getByRole('textbox', { name: 'Not' })).toBe(input);
    expect(input).toHaveValue('Yarım kalan taslak');

    await user.click(screen.getByRole('button', { name: 'Dil yok' }));
    expect(html().getAttribute('lang')).toBe('en-GB');
    expect(html().getAttribute('dir')).toBe('ltr');
    expect(screen.getByRole('status', { name: 'Metin yönü' })).toHaveTextContent('ltr');
    expect(input).toHaveValue('Yarım kalan taslak');
  });
});
