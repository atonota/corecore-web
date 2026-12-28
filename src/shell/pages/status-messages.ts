import { useLanguage } from '@/app/locale';

import { t } from '../messages';

/** Texts of the status pages. The Turkish texts are the ones of the shell. */
const tr = {
  notFound: t.pages.notFound,
  notFoundText: t.pages.notFoundText,
  goHome: t.pages.goHome,
  loadError: t.pages.loadError,
  loadErrorText: t.pages.loadErrorText,
  retry: t.header.state.retry,
};
const en: Record<keyof typeof tr, string> = {
  notFound: 'Page not found',
  notFoundText: 'The address may be wrong. Go to the home page.',
  goHome: 'Go to the home page',
  loadError: 'The page did not load',
  loadErrorText: 'The connection may be lost or the panel may have a new version. Try again.',
  retry: 'Try again',
};
export const statusMessages = { en, tr };

export const useStatusText = () => statusMessages[useLanguage()];
