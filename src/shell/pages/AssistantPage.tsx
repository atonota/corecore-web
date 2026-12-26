import { useLocation } from 'react-router-dom';

import { useMessage } from '@/app/locale';

interface AssistantState {
  q?: string;
}

export default function AssistantPage() {
  const m = useMessage();
  const location = useLocation();
  const q = (location.state as AssistantState | null)?.q ?? '';
  return (
    <div className="shell-page">
      <div className="shell-body">
        <h1 className="shell-h1">{m('shell.pages.assistant')}</h1>
        {q && <blockquote className="shell-quote">{q}</blockquote>}
        <p>{m('shell.pages.assistantText')}</p>
      </div>
    </div>
  );
}
