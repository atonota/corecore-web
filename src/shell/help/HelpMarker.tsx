import { Question } from '@phosphor-icons/react';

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
  if (!help?.selfHelp) return null;
  // The field marker takes the doctype from the record view context (`HelpDoctype`).
  const subject =
    target.kind === 'field' && !target.doctype && doctype ? { ...target, doctype } : target;
  if (target.kind === 'page') {
    return (
      <button
        type="button"
        className="shell-help-page"
        onClick={(e) => help.open(target, e.currentTarget)}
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
          ? m('shell.help.fieldMarker', { label: target.label })
          : m('shell.help.componentMarker', { label: target.label })
      }
      onClick={(e) => help.open(subject, e.currentTarget)}
    >
      <Question aria-hidden="true" />
    </button>
  );
}
