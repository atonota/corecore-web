/**
 * Pseudo locale harness (IC-15, AJA-4042, CW-P6). Vite includes harness entries only in the e2e build.
 * Every text on this page comes from the message catalogue. So in a pseudo locale every text is marked.
 * `?embedded=1` adds one embedded text. The browser test uses it as the negative control.
 * Open with `?pseudo=<tag>&locale=<localeTag>`. The pseudo tags are in `messages/pseudo.ts`.
 */
import '@fontsource-variable/outfit';
import { createRoot } from 'react-dom/client';

import { AppProviders } from '@/app/AppProviders';

import { HarnessPage } from './HarnessPage';
import './harness.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing test root');

const initialLanguage = new URLSearchParams(window.location.search).get('locale') ?? undefined;

createRoot(root).render(
  <AppProviders {...(initialLanguage ? { initialLanguage } : {})}>
    <HarnessPage />
  </AppProviders>,
);
