import { useLocation } from 'react-router-dom';

import { useMessage } from '@/app/locale';

interface AssistantState {
  q?: string;
}

export default function AssistantPage() {
  const m = useMessage();
  const location = useLocation();
  // Only a question the user sent counts. An opened page claims nothing (AJA-6599).
  const q = ((location.state as AssistantState | null)?.q ?? '').trim();
  return (
    <div className="shell-page">
      <div className="shell-body">
        <h1 className="shell-h1">{m('shell.pages.assistant')}</h1>
        {q && <blockquote className="shell-quote">{q}</blockquote>}
        {q && <p role="status">{m('shell.page.assistantReceived')}</p>}
        <p>{m('shell.pages.assistantText')}</p>
      </div>
    </div>
  );
}
