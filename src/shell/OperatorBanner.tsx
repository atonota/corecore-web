// The strip of operator mode (CW-P37). Rules: `operator-mode.ts`.
import { ShieldCheck } from '@phosphor-icons/react';
import { Link } from 'react-router-dom';

import { useMessage } from '@/app/locale';

import './operator-mode.css';

/** The permanent strip of operator mode. It names the mode and offers the way back. */
export function OperatorBanner() {
  const m = useMessage();
  return (
    <div className="shell-operator-bar" role="note" aria-label={m('operator.mode.title')}>
      <ShieldCheck aria-hidden="true" />
      <strong>{m('operator.mode.title')}</strong>
      <span>{m('operator.mode.note')}</span>
      <Link to="/">{m('operator.mode.exit')}</Link>
    </div>
  );
}
