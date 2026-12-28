import { Button, Typography } from 'antd';
import { useState, type ReactNode } from 'react';

import {
  loadBundledCatalog,
  useFailedLanguage,
  useTextReady,
  type AppLanguage,
} from '@/app/locale';

import { AuthLayout } from './AuthLayout';
import messages from './messages.json';

/**
 * Opens a screen when the first language's text is in memory. Until then it shows `waiting`.
 * If the text does not load, it shows a message and a retry button. Neither needs the catalogue.
 */
export function TextGate({
  children,
  waiting = null,
  language,
}: {
  children: ReactNode;
  waiting?: ReactNode;
  /** Language of the error text. Defaults to the language that did not load. */
  language?: AppLanguage;
}) {
  const ready = useTextReady();
  const failed = useFailedLanguage();
  if (ready) return <>{children}</>;
  return failed ? <TextNotLoaded failed={failed} language={language ?? failed} /> : <>{waiting}</>;
}

function TextNotLoaded({ failed, language }: { failed: AppLanguage; language: AppLanguage }) {
  const [busy, setBusy] = useState(false);
  const textLanguage = language === 'tr' ? 'tr' : 'en';
  const text = messages[textLanguage];
  const retry = () => {
    setBusy(true);
    loadBundledCatalog(failed).catch(() => {
      // After a release the old chunk name is gone. Only a fresh page knows the new name.
      // Offline, a reload would replace this screen with the browser's own error page.
      if (navigator.onLine) window.location.reload();
      else setBusy(false);
    });
  };
  return (
    <div lang={textLanguage}>
      <AuthLayout>
        <Typography.Paragraph role="alert" style={{ margin: 0 }}>
          {text.text_not_loaded}
        </Typography.Paragraph>
        <Button block loading={busy} onClick={retry}>
          {text.retry}
        </Button>
      </AuthLayout>
    </div>
  );
}
