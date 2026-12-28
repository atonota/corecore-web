import { Typography } from 'antd';
import { useSyncExternalStore } from 'react';

import messages from './messages.json';

function onPageLanguage(changed: () => void) {
  const observer = new MutationObserver(changed);
  observer.observe(document.documentElement, { attributeFilter: ['lang'] });
  return () => observer.disconnect();
}

/** The notice stands outside the language provider, so it reads the language of the page itself. */
const pageLanguage = () => (document.documentElement.lang.startsWith('tr') ? 'tr' : 'en');

/** Shows a sample data notice on screen while the mock server is on (SZ-12). */
export function SampleDataNotice() {
  const language = useSyncExternalStore(onPageLanguage, pageLanguage);
  return (
    // K3: the text does not touch the screen edge. The margin is a spacing token (`--space-md`).
    <Typography.Paragraph
      role="status"
      type="secondary"
      style={{
        margin: 0,
        paddingBlock: 'var(--space-xxs)',
        paddingInline:
          'max(var(--space-md), env(safe-area-inset-left)) max(var(--space-md), env(safe-area-inset-right))',
      }}
    >
      {messages[language].sample_data_notice}
    </Typography.Paragraph>
  );
}
