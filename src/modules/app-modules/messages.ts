/**
 * Translation hooks for `/administration/modules` (CW-P33).
 * Both hooks share the same resolved language (`env.locale ?? appLanguage`) so fallback contexts
 * without `ModuleEnvironment.locale` stay consistent in a single language.
 */
import { useCallback } from 'react';

import { useLanguage } from '@/app/locale/language-context';
import { translate, type MessageKey, type MessageValues } from '@/app/locale/messages';

import { useModule } from '../context';
import { moduleMessages } from '../messages';

export function useModulesMessage(): (key: MessageKey, values?: MessageValues) => string {
  const appLanguage = useLanguage();
  const envLocale = useModule()?.locale;
  const language = envLocale ?? appLanguage;
  return useCallback(
    (key: MessageKey, values?: MessageValues) => translate(language, key, values),
    [language],
  );
}

export function useAppModulesCopy() {
  const appLanguage = useLanguage();
  const envLocale = useModule()?.locale;
  return moduleMessages[envLocale ?? appLanguage];
}
