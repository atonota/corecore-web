import { useCallback, useEffect, useRef, useState } from 'react';

import { ApiError, userMessage } from '@/api';

import { matchLocale, UI_LOCALES, type LocaleTag } from './language';
import { useApplyLocale, useFailedLanguage, useLanguage, useLocale } from './language-context';

/** Saves the chosen language to the user profile. Throws if the server rejects it. */
export type SaveLanguage = (code: string, signal: AbortSignal) => Promise<void>;

/** The visible text of the language button. */
const MESSAGES = {
  en: {
    label: 'Language',
    saving: 'Saving the language.',
    failed: (reason: string) => `The language did not change. ${reason}`,
    unknown: 'The server did not save the choice. Try again.',
    notLoaded:
      'The new language did not load. Choose the language again. If it still does not load, refresh the page.',
  },
  tr: {
    label: 'Dil',
    saving: 'Dil kaydediliyor.',
    failed: (reason: string) => `Dil değişmedi. ${reason}`,
    unknown: 'Sunucu seçimi kaydetmedi. Yeniden deneyin.',
    notLoaded: 'Yeni dil yüklenemedi. Dili yeniden seçin. Dil yine yüklenmezse sayfayı yenileyin.',
  },
} as const;

export interface LanguageChoice {
  /** The language the screen uses now. */
  locale: LocaleTag;
  /** The saved language. `undefined` if nothing is saved. */
  pending: LocaleTag | undefined;
  /** Why the language did not change: a rejected save or text that did not load. */
  error: string | undefined;
  /** Supported languages. Each language's name is in that language. */
  options: readonly (typeof UI_LOCALES)[number][];
  /** The visible text in the current language. */
  text: (typeof MESSAGES)[keyof typeof MESSAGES];
  /**
   * Chooses a language. The choice is the target state (AJA-1772).
   * Choosing the code already in the profile sends no request.
   * A new choice is ignored while a save is running.
   * The screen changes only after the profile save succeeds. The page is not reloaded.
   */
  choose: (locale: LocaleTag) => void;
}

/** The language button's state and actions. `save` writes the choice to the profile. */
export function useLanguageChoice(
  save: SaveLanguage,
  languageCodes: readonly string[] | undefined,
  profileLanguageCode?: string,
): LanguageChoice {
  const locale = useLocale();
  const language = useLanguage();
  const applyLocale = useApplyLocale();
  const failedLanguage = useFailedLanguage();
  const [pending, setPending] = useState<LocaleTag | undefined>(undefined);
  const [failure, setFailure] = useState<unknown>(undefined);
  const busy = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const messageLocale = language === 'tr' ? 'tr' : 'en';
  const text = MESSAGES[messageLocale];
  const options = UI_LOCALES.filter(({ tag }) =>
    languageCodes?.some((code) => matchLocale(code) === tag),
  );

  useEffect(
    () => () => {
      controller.current?.abort();
    },
    [],
  );

  const choose = useCallback(
    (next: LocaleTag) => {
      if (busy.current) return;
      const code =
        languageCodes?.find(
          (code) => code.trim().replace('_', '-').toLowerCase() === next.toLowerCase(),
        ) ?? languageCodes?.find((code) => matchLocale(code) === next);
      if (code === undefined) return;
      if (code === profileLanguageCode) {
        if (next !== locale) {
          setFailure(undefined);
          applyLocale(next);
        }
        return;
      }
      if (profileLanguageCode === undefined && next === locale) return;
      busy.current = true;
      const ctrl = new AbortController();
      controller.current = ctrl;
      setPending(next);
      setFailure(undefined);
      save(code, ctrl.signal).then(
        () => {
          busy.current = false;
          if (ctrl.signal.aborted) return;
          setPending(undefined);
          applyLocale(next);
        },
        (error: unknown) => {
          busy.current = false;
          if (ctrl.signal.aborted) return;
          setPending(undefined);
          setFailure(error ?? new Error('save failed'));
        },
      );
    },
    [applyLocale, languageCodes, locale, profileLanguageCode, save],
  );

  const error =
    failure === undefined
      ? failedLanguage && text.notLoaded
      : text.failed(
          failure instanceof ApiError ? userMessage(failure, messageLocale) : text.unknown,
        );

  return { locale, pending, error, options, text, choose };
}
