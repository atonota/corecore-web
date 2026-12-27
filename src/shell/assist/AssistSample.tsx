import { ArrowCounterClockwise, Check, FileText } from '@phosphor-icons/react';
import { Button } from 'antd';
import { useId, useState } from 'react';

import { rtlIconProps } from '@/design/icon-direction';

import { useMessage, type MessageKey } from '@/app/locale';

type ModeKey = 'ask' | 'search' | 'draft' | 'act';

const MODE_KEYS: readonly ModeKey[] = ['ask', 'search', 'draft', 'act'];

/** Sample tool events. The tool name is an identifier, so it is not translated. */
const EVENTS: readonly { tool: string; text: MessageKey }[] = [
  { tool: 'izin_talebi.oku', text: 'shell.assist.sample.event.read' },
  { tool: 'izin_bakiyesi.hesapla', text: 'shell.assist.sample.event.balance' },
  { tool: 'oneri.ac', text: 'shell.assist.sample.event.proposal' },
];

const FACTS = ['risk', 'target', 'undo'] as const;

/** A table cell: a catalogue text, or a number that has no words. */
type Cell = { key: MessageKey } | { number: string };

/** Sample before and after rows. */
const DIFF_ROWS: readonly { field: MessageKey; before: Cell; after: Cell }[] = [
  {
    field: 'shell.assist.sample.diff.endDate.field',
    before: { key: 'shell.assist.sample.diff.endDate.before' },
    after: { key: 'shell.assist.sample.diff.endDate.after' },
  },
  { field: 'shell.assist.sample.diff.days.field', before: { number: '5' }, after: { number: '4' } },
];

/**
 * Sample flow of the assistant's six steps (AJA-4330). Source: approved draft AJA-880.
 * Nothing comes from the server. There is no progress indicator, no timer and no live state.
 * The action buttons are disabled: no button in this sample performs an action.
 * Only the mode choice is interactive; native radios give arrow key selection.
 */
export function AssistSample() {
  const m = useMessage();
  const ids = useId();
  const cell = (c: Cell) => ('key' in c ? m(c.key) : c.number);
  const [mode, setMode] = useState<ModeKey>('act');

  return (
    <div className="shell-assist-sample">
      <p className="shell-assist-sample-note">
        <span className="shell-assist-sample-badge">{m('shell.assist.sample.badge')}</span>
        <span>{m('shell.assist.sample.note')}</span>
      </p>
      <ol className="shell-assist-steps" aria-label={m('shell.assist.sample.stepsLabel')}>
        <li className="shell-assist-step">
          <h3>{m('shell.assist.sample.steps.intent')}</h3>
          <div role="radiogroup" aria-labelledby={`${ids}-mode`} className="shell-assist-modes">
            <span id={`${ids}-mode`} className="shell-assist-modes-label">
              {m('shell.assist.sample.modeLabel')}
            </span>
            {MODE_KEYS.map((key) => (
              <label key={key} className="shell-assist-mode">
                <input
                  type="radio"
                  className="shell-vh"
                  name={`${ids}-modes`}
                  value={key}
                  checked={mode === key}
                  onChange={() => setMode(key)}
                />
                {m(`shell.assist.sample.modes.${key}`)}
              </label>
            ))}
          </div>
          <p className="shell-assist-msg">{m('shell.assist.sample.intentText')}</p>
        </li>
        <li className="shell-assist-step">
          <h3>{m('shell.assist.sample.steps.plan')}</h3>
          <p className="shell-muted">{m('shell.assist.sample.planNote')}</p>
          <ul className="shell-assist-events">
            {EVENTS.map((e) => (
              <li key={e.tool}>
                <Check aria-hidden="true" />
                <span>
                  <code>{e.tool}</code> {m(e.text)}
                </span>
              </li>
            ))}
          </ul>
        </li>
        <li className="shell-assist-step">
          <h3>{m('shell.assist.sample.steps.preview')}</h3>
          <div
            className="shell-assist-review"
            role="group"
            aria-label={m('shell.assist.sample.previewLabel')}
          >
            <p>
              <strong>{m('shell.assist.sample.previewTitle')}</strong>
            </p>
            <dl>
              {FACTS.map((f) => (
                <div key={f}>
                  <dt>{m(`shell.assist.sample.fact.${f}.term`)}</dt>
                  <dd>{m(`shell.assist.sample.fact.${f}.value`)}</dd>
                </div>
              ))}
            </dl>
            <div
              data-scroll-x
              tabIndex={0}
              role="region"
              aria-label={m('shell.assist.sample.diffScroll')}
            >
              <table className="shell-assist-diff">
                <caption className="shell-vh">{m('shell.assist.sample.diffCaption')}</caption>
                <thead>
                  <tr>
                    <th scope="col">{m('shell.assist.sample.diffHead.field')}</th>
                    <th scope="col">{m('shell.assist.sample.diffHead.before')}</th>
                    <th scope="col">{m('shell.assist.sample.diffHead.after')}</th>
                  </tr>
                </thead>
                <tbody>
                  {DIFF_ROWS.map((r) => (
                    <tr key={r.field}>
                      <th scope="row">{m(r.field)}</th>
                      <td>{cell(r.before)}</td>
                      <td>{cell(r.after)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="shell-assist-source">
              <FileText aria-hidden="true" />
              <span>{m('shell.assist.sample.source')}</span>
            </p>
          </div>
        </li>
        <li className="shell-assist-step">
          <h3>{m('shell.assist.sample.steps.approval')}</h3>
          <p className="shell-muted">{m('shell.assist.sample.approvalText')}</p>
          <div className="shell-assist-row">
            <Button type="primary" disabled>
              {m('shell.assist.sample.approve')}
            </Button>
            <Button disabled>{m('shell.assist.sample.reject')}</Button>
          </div>
        </li>
        <li className="shell-assist-step">
          <h3>{m('shell.assist.sample.steps.apply')}</h3>
          <p className="shell-muted">{m('shell.assist.sample.applyText')}</p>
        </li>
        <li className="shell-assist-step">
          <h3>{m('shell.assist.sample.steps.undo')}</h3>
          <p className="shell-muted">{m('shell.assist.sample.undoText')}</p>
          <div className="shell-assist-row">
            <Button
              disabled
              icon={
                <ArrowCounterClockwise
                  aria-hidden="true"
                  {...rtlIconProps('ArrowCounterClockwise')}
                />
              }
            >
              {m('shell.assist.sample.undoButton')}
            </Button>
          </div>
        </li>
      </ol>
    </div>
  );
}
