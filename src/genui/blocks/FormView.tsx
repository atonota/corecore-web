import { CheckCircle, Lightning, XCircle } from '@phosphor-icons/react';
import { Alert, Button, Checkbox, Form, Select, Tag } from 'antd';
import { PlainInput as Input } from '@/components/controls';
import { useState, type ReactElement } from 'react';

import type { FormBlock, FormField, FormValues, GenUIActionHandler, GenUIDecision } from '../types';
import { useReplyLang } from '../reply-language';
import { useGenuiStrings } from '../useGenuiStrings';
import { ChangeTable, type ShownChange } from './ChangeTable';
import { useDecision } from './useDecision';
import { ServerText } from './ServerText';

function initialValues(fields: FormField[]): FormValues {
  const values: FormValues = {};
  for (const field of fields) {
    if (field.value !== undefined) values[field.name] = field.value;
    else values[field.name] = field.kind === 'checks' ? [] : '';
  }
  return values;
}

/** Turns a value into readable on-screen text. For options it shows the label. */
function display(field: FormField, value: string | string[] | undefined): string {
  const list = Array.isArray(value) ? value : value ? [value] : [];
  const labels = list.map((v) => field.options?.find((o) => o.value === v)?.label ?? v);
  return labels.join(', ');
}

function diff(fields: FormField[], before: FormValues, after: FormValues): ShownChange[] {
  return fields.map((field) => ({
    field: field.label,
    before: display(field, before[field.name]),
    after: display(field, after[field.name]),
    typed: field.kind === 'text' && after[field.name] !== before[field.name],
  }));
}

/**
 * Form.Item passes the ID, value and change handler to its child.
 * So all incoming props are forwarded to the control.
 */
function FieldControl({
  field,
  disabled,
  ...control
}: {
  field: FormField;
  disabled: boolean;
  id?: string;
}) {
  const options = field.options ?? [];
  const mark = useReplyLang();
  switch (field.kind) {
    case 'select':
      // Option labels stay plain strings: antd builds the option names from them.
      // The list opens outside the card, so it carries its own mark. An empty list shows a UI text.
      return (
        <Select
          {...control}
          {...mark}
          options={options}
          disabled={disabled}
          {...(mark.lang && options.length > 0
            ? { popupRender: (menu: ReactElement) => <div {...mark}>{menu}</div> }
            : {})}
        />
      );
    case 'checks':
      return (
        <Checkbox.Group
          {...control}
          options={options.map(({ value, label }) => ({
            value,
            label: <ServerText>{label}</ServerText>,
          }))}
          disabled={disabled}
        />
      );
    default:
      return <Input {...control} disabled={disabled} />;
  }
}

/**
 * Form block (U4, AX-6).
 * The Save button shows the diff first. Values are sent only with "Approve and send".
 * The backend does the save. The UI never invents the save result itself.
 */
export function FormView({
  block,
  onAction,
  busy = false,
  decided,
}: {
  block: FormBlock;
  onAction: GenUIActionHandler;
  busy?: boolean;
  decided?: GenUIDecision | undefined;
}) {
  const text = useGenuiStrings();
  const mark = useReplyLang();
  const [form] = Form.useForm<FormValues>();
  const [initial] = useState(() => initialValues(block.fields));
  const [pending, setPending] = useState<FormValues | null>(null);
  const { decision, notice, locked, apply } = useDecision(decided);

  const send = (next: GenUIDecision, values?: FormValues) => {
    if (locked || busy) return;
    const result = onAction({
      kind: 'form',
      blockId: block.id,
      decision: next,
      title: block.title,
      ...(values ? { values } : {}),
    });
    apply(next, result);
  };

  const tag =
    decision === 'approved'
      ? text.form.tagApproved
      : decision === 'rejected'
        ? text.form.tagRejected
        : notice === 'used'
          ? text.form.tagUsed
          : pending
            ? text.form.tagCheck
            : text.form.tagDraft;

  return (
    <section data-genui="form" className="genui-card genui-form">
      <header className="genui-card-h">
        <Lightning aria-hidden />
        <strong>
          <ServerText>{block.title}</ServerText>
        </strong>
        <Tag bordered={false} className="genui-tag">
          {tag}
        </Tag>
      </header>
      <Form<FormValues>
        form={form}
        layout="vertical"
        initialValues={initial}
        onFinish={(values) => setPending(values)}
        disabled={locked || pending !== null}
        requiredMark={false}
      >
        <div className="genui-fields">
          {block.fields.map((field) => (
            <Form.Item
              key={field.name}
              name={field.name}
              // A plain string keeps antd's label tooltip.
              label={mark.lang ? <ServerText>{field.label}</ServerText> : field.label}
              rules={
                field.required ? [{ required: true, message: text.form.required(field.label) }] : []
              }
            >
              <FieldControl field={field} disabled={locked || pending !== null} />
            </Form.Item>
          ))}
        </div>

        {pending && !locked && (
          <div className="genui-review">
            <p className="genui-summary">{text.form.review}</p>
            <ChangeTable changes={diff(block.fields, initial, pending)} />
          </div>
        )}

        {busy && !locked && <p className="genui-muted-text">{text.busyNote}</p>}
        {notice === 'busy' && (
          <Alert type="error" showIcon message={text.failedNote} role="alert" />
        )}
        {notice === 'used' && (
          <Alert type="warning" showIcon message={text.usedNote} role="alert" />
        )}

        {locked && !decision ? null : decision ? (
          <p role="status" className="genui-done-line">
            {decision === 'approved' ? (
              <CheckCircle weight="fill" aria-hidden />
            ) : (
              <XCircle weight="fill" aria-hidden />
            )}
            {decision === 'approved' ? text.form.approvedNote : text.form.rejectedNote}
          </p>
        ) : pending ? (
          <div className="genui-actions">
            <Button type="primary" disabled={busy} onClick={() => send('approved', pending)}>
              {text.form.approveAndSend}
            </Button>
            <Button disabled={false} onClick={() => setPending(null)}>
              {text.form.backToEdit}
            </Button>
          </div>
        ) : (
          <div className="genui-actions">
            <Button type="primary" htmlType="submit" disabled={busy}>
              {text.form.save}
            </Button>
            <Button disabled={busy} onClick={() => send('rejected')}>
              {text.reject}
            </Button>
          </div>
        )}
      </Form>
    </section>
  );
}
