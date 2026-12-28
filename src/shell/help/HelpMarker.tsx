import { Question } from '@phosphor-icons/react';
import { useEffect } from 'react';

import { useMessage } from '@/app/locale';

import type { HelpTarget } from './context';
import { useHelp, useHelpDoctype } from './context';

/**
 * Help marker. Visible only while self-service support mode is on.
 * A field marker is announced to screen readers with the field name. Example: "Help for the Title field".
 * A component marker is announced with the component name. Example: "Help for the Record form component".
 */
export function HelpMarker({ target }: { target: HelpTarget }) {
  const m = useMessage();
  const help = useHelp();
  const doctype = useHelpDoctype();
  // The field marker takes the doctype from the record view context (`HelpDoctype`).
  const subject =
    target.kind === 'field' && !target.doctype && doctype ? { ...target, doctype } : target;
  const refresh = help?.refresh;
  const label = target.kind === 'field' ? target.label : undefined;
  const description = target.kind === 'field' ? target.description : undefined;
  useEffect(() => {
    refresh?.(subject);
    // `subject` is a new object on every render. Only its texts can go stale.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refresh, label, description]);
  if (!help?.selfHelp) return null;
  if (subject.kind === 'page') {
    return (
      <button
        type="button"
        className="shell-help-page"
        onClick={(e) => help.open(subject, e.currentTarget)}
      >
        <Question aria-hidden="true" />
        {m('shell.help.pageMarker')}
      </button>
    );
  }
  return (
    <button
      type="button"
      className="shell-iconbtn shell-help-mark"
      aria-label={
        subject.kind === 'field'
          ? m('shell.help.fieldMarker', { label: subject.label })
          : m('shell.help.componentMarker', { label: m(subject.labelKey) })
      }
      onClick={(e) => help.open(subject, e.currentTarget)}
    >
      <Question aria-hidden="true" />
    </button>
  );
}
