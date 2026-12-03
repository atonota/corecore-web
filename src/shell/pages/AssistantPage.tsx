import { useLocation } from 'react-router-dom';

import { t } from '../messages';

interface AssistantState {
  q?: string;
}

export default function AssistantPage() {
  const location = useLocation();
  // Only a question the user sent counts. An opened page claims nothing (AJA-6599).
  const q = ((location.state as AssistantState | null)?.q ?? '').trim();
  return (
    <div className="shell-page">
      <div className="shell-body">
        <h1 className="shell-h1">{t.pages.assistant}</h1>
        {q && <blockquote className="shell-quote">{q}</blockquote>}
        {q && <p role="status">{t.pages.assistantReceived}</p>}
        <p>{t.pages.assistantText}</p>
      </div>
    </div>
  );
}
