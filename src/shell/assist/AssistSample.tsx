import { ArrowCounterClockwise, Check, FileText } from '@phosphor-icons/react';
import { Button } from 'antd';
import { useId, useState } from 'react';

import { useLanguage, useMessage } from '@/app/locale';
import { rtlIconProps } from '@/design/icon-direction';

import { sampleMessages } from './sampleMessages';

const MODE_KEYS = ['ask', 'search', 'draft', 'act'] as const;
type ModeKey = (typeof MODE_KEYS)[number];

/**
 * Sample flow of the assistant's six steps (AJA-4330). Source: approved draft AJA-880.
 * Nothing comes from the server. There is no progress indicator, no timer and no live state.
 * The action buttons are disabled: no button in this sample performs an action.
 * Only the mode choice is interactive; native radios give arrow key selection.
 */
export function AssistSample() {
  const m = useMessage();
  const s = sampleMessages[useLanguage()];
  const ids = useId();
  const [mode, setMode] = useState<ModeKey>('act');

  return (
    <div className="shell-assist-sample">
      <p className="shell-assist-sample-note">
        <span className="shell-assist-sample-badge">{s.badge}</span>
        <span>{s.note}</span>
      </p>
      <ol className="shell-assist-steps" aria-label={s.stepsLabel}>
        <li className="shell-assist-step">
          <h3>{m('aiStudio.step.intent')}</h3>
          <div role="radiogroup" aria-labelledby={`${ids}-mode`} className="shell-assist-modes">
            <span id={`${ids}-mode`} className="shell-assist-modes-label">
              {m('aiStudio.mode.label')}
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
                {m(`aiStudio.mode.${key}`)}
              </label>
            ))}
          </div>
          <p className="shell-assist-msg">{s.intentText}</p>
        </li>
        <li className="shell-assist-step">
          <h3>{m('aiStudio.step.plan')}</h3>
          <p className="shell-muted">{s.planNote}</p>
          <ul className="shell-assist-events">
            {s.events.map((e) => (
              <li key={e.tool}>
                <Check aria-hidden="true" />
                <span>
                  <code>{e.tool}</code> {e.text}
                </span>
              </li>
            ))}
          </ul>
        </li>
        <li className="shell-assist-step">
          <h3>{m('aiStudio.step.preview')}</h3>
          <div className="shell-assist-review" role="group" aria-label={s.previewLabel}>
            <p>
              <strong>{s.previewTitle}</strong>
            </p>
            <dl>
              {s.facts.map((f) => (
                <div key={f.term}>
                  <dt>{f.term}</dt>
                  <dd>{f.value}</dd>
                </div>
              ))}
            </dl>
            <div data-scroll-x tabIndex={0} role="region" aria-label={s.diffScroll}>
              <table className="shell-assist-diff">
                <caption className="shell-vh">{s.diffCaption}</caption>
                <thead>
                  <tr>
                    <th scope="col">{s.diffHead.field}</th>
                    <th scope="col">{s.diffHead.before}</th>
                    <th scope="col">{s.diffHead.after}</th>
                  </tr>
                </thead>
                <tbody>
                  {s.diffRows.map((r) => (
                    <tr key={r.field}>
                      <th scope="row">{r.field}</th>
                      <td>{r.before}</td>
                      <td>{r.after}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="shell-assist-source">
              <FileText aria-hidden="true" />
              <span>{s.source}</span>
            </p>
          </div>
        </li>
        <li className="shell-assist-step">
          <h3>{m('aiStudio.step.approval')}</h3>
          <p className="shell-muted">{s.approvalText}</p>
          <div className="shell-assist-row">
            <Button type="primary" disabled>
              {m('collection.bulk.approve')}
            </Button>
            <Button disabled>{m('shell.share.decline')}</Button>
          </div>
        </li>
        <li className="shell-assist-step">
          <h3>{m('aiStudio.step.apply')}</h3>
          <p className="shell-muted">{s.applyText}</p>
        </li>
        <li className="shell-assist-step">
          <h3>{m('aiStudio.step.undo')}</h3>
          <p className="shell-muted">{s.undoText}</p>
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
              {s.undoButton}
            </Button>
          </div>
        </li>
      </ol>
    </div>
  );
}
