import { Minus, Plus } from '@phosphor-icons/react';
import { Button, Form, InputNumber, Space } from 'antd';
import { useLanguage } from '@/app/locale';
import { UnreadNumber } from '@/app/locale/unread-number';
import { useNumberInput } from '@/app/locale/useNumberInput';
import { PlainInput as Input, Tabs } from '@/components/controls';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';

import { useMessage } from '@/app/locale';
import type { ModuleRegistration } from '@/modules/registry';
import { closedRecord } from '@/views/collection';

import { useDisplayNames } from '../display-names';
import { PageHeader } from '../header/PageHeader';
import type { HeaderState } from '../header/PageHeader';
import { routes } from '../paths';
import type { SampleRow } from '../sampleData';
import { findGroup, findLeaf, sampleRows } from '../sampleData';
import { useViewData } from '../view-data';
import CollectionRoute from './CollectionRoute';
import { recordLayout, useRecordCompact, useRecordRoom } from './recordLayout';
import './record-split.css';

type Draft = Pick<SampleRow, 'title' | 'party'> & { amount: number | UnreadNumber };

export default function RecordPage({ modules = [] }: { modules?: readonly ModuleRegistration[] }) {
  const { module = '', doctype = '', name = '' } = useParams();
  const { search, key } = useLocation();
  const m = useMessage();
  const names = useDisplayNames();
  const split = useRef<HTMLDivElement>(null);
  const record = useRef<HTMLDivElement>(null);
  const room = useRecordRoom(split);
  const compact = useRecordCompact();
  const declared = modules.find(({ id }) => id === module)?.recordLayout;
  const layout = recordLayout(compact, Boolean(useViewData()?.collection), declared, room);
  const navigate = useNavigate();
  const collection = `${routes.collection(module, doctype)}${search}`;
  // The first page of the visit has the key `default`. It leaves the focus at the top of the page.
  const arrived = key !== 'default';
  useEffect(() => {
    closedRecord.name = '';
    // The opened record takes the focus, also from the side list. So the form is one step away, and
    // "Close" gives the focus back to the row. A control inside the record keeps it.
    if (arrived && !record.current?.contains(document.activeElement))
      record.current?.focus({ preventScroll: true });
    return () => {
      closedRecord.name = name;
    };
  }, [name, arrived]);
  const side = layout === 'side';
  // The list loads when it is first shown. Later a narrow screen only hides it, so its selection and typed
  // search stay. The record keeps its place in the tree, so its unsaved draft stays (VIEW-13).
  const [opened, setOpened] = useState(side);
  if (side && !opened) setOpened(true);
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!side && list.current?.contains(document.activeElement))
      record.current?.focus({ preventScroll: true });
    // A hidden box loses its scroll place.
    if (side)
      list.current
        ?.querySelector('[aria-current="page"]')
        ?.closest('li, tr')
        ?.scrollIntoView?.({ block: 'nearest' });
  }, [side]);
  return (
    <div ref={split} className="shell-record-split" data-record-layout={layout}>
      {opened ? (
        <div
          ref={list}
          hidden={!side}
          className="shell-record-split-list"
          data-record-part="list"
          role="region"
          aria-label={m('collection.header.eyebrow')}
        >
          <CollectionRoute embedded hidden={!side} />
        </div>
      ) : null}
      <div
        ref={record}
        className="shell-record-split-record"
        data-record-part="record"
        role="region"
        aria-label={names.record(doctype, name)}
        tabIndex={-1}
      >
        {layout === 'tab' && (
          <Tabs
            value="form"
            options={[
              { value: 'list', label: m('collection.header.eyebrow') },
              { value: 'form', label: m('collection.viewType.option.form') },
            ]}
            onChange={(value) => {
              if (value === 'list') void navigate(collection);
            }}
          />
        )}
        <Link className="shell-record-split-close" to={collection}>
          {m('collection.sheet.close')}
        </Link>
        <RecordContent search={search} />
      </div>
    </div>
  );
}

function RecordContent({ search }: { search: string }): ReactNode {
  const m = useMessage();
  const { module = '', doctype = '', name = '' } = useParams();
  const navigate = useNavigate();
  const rows = useMemo(() => sampleRows(doctype), [doctype]);
  const index = rows.findIndex((r) => r.name === name);
  const row = rows[index];
  const leaf = findLeaf(module, doctype);
  const group = findGroup(module);
  // If the app entry has connected the record view, the record comes from the server. The sample record is
  // shown only when there is no connection (test pages).
  const Live = useViewData()?.record?.Component;

  // The shell renders the page frame. The record component supplies only the content.
  if (Live) {
    return (
      <div className="shell-page">
        <div className="shell-body">
          <Live module={module} doctype={doctype} name={name} />
        </div>
      </div>
    );
  }

  if (!row) {
    return (
      <div className="shell-page">
        <div className="shell-body">
          <h1>{m('shell.page.notFound')}</h1>
        </div>
      </div>
    );
  }

  return (
    <RecordForm
      key={row.name}
      row={row}
      index={index + 1}
      total={rows.length}
      crumbs={[
        ...(group ? [{ label: group.label }] : []),
        { label: leaf?.label ?? doctype, to: `${routes.collection(module, doctype)}${search}` },
        { label: row.name },
      ]}
      onGo={(i) => {
        const r = rows[i - 1];
        if (r) navigate(`${routes.record(module, doctype, r.name)}${search}`);
      }}
      onViewChange={(v) => v !== 'form' && navigate(routes.collection(module, doctype, v))}
    />
  );
}

interface RecordFormProps {
  row: SampleRow;
  index: number;
  total: number;
  crumbs: { label: string; to?: string }[];
  onGo: (i: number) => void;
  onViewChange: (v: Parameters<typeof PageHeader>[0]['view']) => void;
}

function RecordForm({ row, index, total, crumbs, onGo, onViewChange }: RecordFormProps) {
  const m = useMessage();
  const initial: Draft = { title: row.title, party: row.party, amount: row.amount };
  const [saved, setSaved] = useState<Draft>(initial);
  const [draft, setDraft] = useState<Draft>(initial);
  const locale = useLanguage();
  const { amount } = draft;
  const setAmount = (next: number | UnreadNumber | null) =>
    setDraft({ ...draft, amount: next ?? 0 });
  const unread = amount instanceof UnreadNumber;
  const amountError = unread && amount.settled;
  const numberInput = useNumberInput({ value: amount, onChange: setAmount, min: 0 });
  const changes = (Object.keys(draft) as (keyof Draft)[]).filter(
    (k) => draft[k] !== saved[k],
  ).length;

  const state: HeaderState =
    changes > 0
      ? {
          kind: 'dirty',
          changes,
          onDiscard: () => setDraft(saved),
          onSave: () => {
            if (!unread) setSaved(draft);
          },
        }
      : { kind: 'normal', syncedAt: '10:42' };

  return (
    <div className="shell-page">
      <PageHeader
        title={row.title}
        crumbs={crumbs}
        view="form"
        onViewChange={onViewChange}
        state={state}
        record={{
          index,
          total,
          onPrev: () => onGo(index - 1),
          onNext: () => onGo(index + 1),
        }}
      />
      <div className="shell-body">
        <p className="shell-muted">{m('shell.page.sample')}</p>
        <Form layout="vertical" className="shell-form">
          <Form.Item label={m('shell.form.title')} htmlFor="rec-title">
            <Input
              id="rec-title"
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            />
          </Form.Item>
          <Form.Item label={m('shell.form.person')} htmlFor="rec-party">
            <Input
              id="rec-party"
              value={draft.party}
              onChange={(e) => setDraft({ ...draft, party: e.target.value })}
            />
          </Form.Item>
          <Form.Item
            label={m('shell.form.amount')}
            htmlFor="rec-amount"
            {...(amountError && {
              validateStatus: 'error',
              help: (
                <span id="rec-amount-error">{amount.message(locale, m('shell.form.amount'))}</span>
              ),
            })}
          >
            {/* antd's own arrows have English names and are small. Buttons named in the open language are used (K4). */}
            <Space.Compact block>
              <InputNumber<number>
                id="rec-amount"
                className="shell-wide"
                value={unread ? null : amount}
                min={0}
                {...numberInput}
                controls={false}
                {...(amountError && {
                  'aria-invalid': true,
                  'aria-describedby': 'rec-amount-error',
                })}
                onChange={setAmount}
              />
              <Button
                aria-label={m('shell.page.decrease')}
                icon={<Minus aria-hidden="true" />}
                disabled={unread || amount <= 0}
                onClick={() => !unread && setAmount(Math.max(0, amount - 1))}
              />
              <Button
                aria-label={m('shell.page.increase')}
                icon={<Plus aria-hidden="true" />}
                disabled={unread}
                onClick={() => !unread && setAmount(amount + 1)}
              />
            </Space.Compact>
          </Form.Item>
        </Form>
      </div>
    </div>
  );
}
