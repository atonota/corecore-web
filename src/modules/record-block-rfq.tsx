import { useEffect, useRef, useState } from 'react';

import { useLanguage, useMessage } from '@/app/locale';
import { Button } from '@/components/controls';
import { ActionDialog } from '@/components/dialog';

import type { RecordBlockProps } from './record-block-list';

type Row = Record<string, unknown>;
/** A draft request as the preview shows it: one line per emailed supplier and per item. */
interface Draft {
  modified: string;
  recipients: string[];
  items: string[];
}

const rows = (value: unknown) => (Array.isArray(value) ? (value as Row[]) : []);
const line = (...parts: unknown[]) => parts.filter(Boolean).join(' · ');

/**
 * Reads the record envelope. A submitted request has no draft (`null`). ERPNext emails a
 * supplier row unless its `send_email` is 0.
 */
function readDraft(body: unknown, language: string): Draft | null {
  const data = (body as { data?: Row } | null)?.data;
  if (typeof data?.['modified'] !== 'string') throw new Error('invalid_response');
  if (data['docstatus'] !== 0) return null;
  const qty = new Intl.NumberFormat(language);
  return {
    modified: data['modified'],
    recipients: rows(data['suppliers'])
      .filter((r) => r['send_email'] !== 0)
      .map((r) => line(r['supplier_name'] ?? r['supplier'], r['email_id'])),
    items: rows(data['items']).map((r) =>
      line(r['item_name'] ?? r['item_code'], `${qty.format(Number(r['qty']))} ${r['uom'] ?? ''}`),
    ),
  };
}

/**
 * Sends a draft request for quotation after a preview (CW-P58-A). Closing the preview sends
 * nothing. Sending submits the record through the shared record address; the server emails the
 * suppliers on submit and checks the submit permission and the `modified` value.
 */
export default function RfqSendBlock({ doctype, name, api }: RecordBlockProps) {
  const m = useMessage();
  const language = useLanguage();
  // `undefined` while reading, `false` when the read failed.
  const [draft, setDraft] = useState<Draft | null | false>();
  const [phase, setPhase] = useState<'sending' | 'failed' | 'sent'>();
  const [open, setOpen] = useState(false);
  const busy = useRef(false);
  const path = `/api/resource/${encodeURIComponent(doctype)}/${encodeURIComponent(name)}`;

  useEffect(() => {
    let live = true;
    void api
      ?.requestDocument({ method: 'GET', path })
      .then((r) => {
        if (!r.ok) throw r.error;
        return readDraft(r.body, language);
      })
      .catch(() => false as const)
      .then((next) => live && setDraft(next));
    return () => {
      live = false;
    };
  }, [api, path, language]);

  if (phase === 'sent') return <p role="status">{m('modules.buying.rfqPreview.sent')}</p>;
  if (draft === false) return <p role="alert">{m('modules.recordBlocks.failed')}</p>;
  // Nothing shows while reading, and nothing for a request already sent.
  if (!api || !draft) return null;
  const canSend = draft.recipients.length > 0 && draft.items.length > 0;

  const send = async () => {
    // The ref blocks a second click before the next render.
    if (!canSend || busy.current) return;
    busy.current = true;
    setPhase('sending');
    const body = { docstatus: 1, modified: draft.modified };
    const r = await api.requestDocument({ method: 'PUT', path, body }).catch(() => undefined);
    busy.current = false;
    setOpen(false);
    // A failed send keeps the draft and shows the failure above the button.
    setPhase(r?.ok ? 'sent' : 'failed');
  };

  const list = (key: 'recipients' | 'items') => (
    <>
      <h3 id={`rfq-${key}`}>{m(`modules.buying.rfqPreview.${key}`)}</h3>
      {draft[key].length ? (
        <ul aria-labelledby={`rfq-${key}`}>
          {draft[key].map((text, i) => (
            <li key={i}>{text}</li>
          ))}
        </ul>
      ) : (
        <p>{m('modules.common.empty')}</p>
      )}
    </>
  );

  return (
    <>
      <h2 className="rv-section-title">{m('modules.buying.rfqPreview.title')}</h2>
      {phase === 'failed' ? <p role="alert">{m('modules.buying.rfqPreview.failed')}</p> : null}
      <Button onClick={() => setOpen(true)}>{m('modules.buying.rfqPreview.open')}</Button>
      <ActionDialog
        open={open}
        title={m('modules.buying.rfqPreview.title')}
        confirmLabel={m('modules.buying.rfqPreview.title')}
        cancelLabel={m('modules.buying.rfqPreview.keep')}
        loading={phase === 'sending'}
        confirmButtonProps={{ disabled: !canSend }}
        onCancel={() => !busy.current && setOpen(false)}
        onConfirm={() => void send()}
      >
        {list('recipients')}
        {list('items')}
      </ActionDialog>
    </>
  );
}
