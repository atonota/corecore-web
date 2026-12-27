import { Button, ConfigProvider, DatePicker, Flex, Input, InputNumber, Typography } from 'antd';
import dayjs from 'dayjs';
import { useId, useState } from 'react';

import {
  LanguageProvider,
  useFormat,
  useLanguage,
  useLocaleBundle,
  useMessage,
  useSetLanguage,
  type MeasurementSystem,
  type SiteFormatting,
} from './locale';
import { readCountry } from './locale/country-formats';
import { shortDate } from './locale/short-date';
import { UnreadNumber } from './locale/unread-number';
import { useNumberInput } from './locale/useNumberInput';

import './LocaleDemoPage.css';

/**
 * Locale demo page (AJA-1770). Opens at `/_demo/locale` only in the e2e build.
 * The query string stands in for the boot data's `locale` fields:
 * `region`, `currency` (`transaction_currency`), `tz` (`time_zone`), `measurement` (`measurement_system`)
 * and `formats` (the country formats as JSON). With `formats` the page also shows a number field and a calendar.
 * Without a query the page behaves like an old server: no new fields, fallback language `en-GB`.
 * The page has its own language context, so the session's boot data does not overwrite the query values.
 * The page text comes from the message catalogue (`localeDemo.*`, AJA-4105).
 */

const AMOUNT = 1234567.89;
const ROAD_KM = 42.195;
const CLOSES_AT = '2026-11-27T22:30:00Z';
const DUE_DAY = '2026-11-27';

/** Reads the demo boot data from the query string. Unknown values are left out. */
function formattingFromQuery(search: string): SiteFormatting {
  const query = new URLSearchParams(search);
  const measurement = query.get('measurement');
  const system: MeasurementSystem | undefined =
    measurement === 'metric' || measurement === 'imperial' ? measurement : undefined;
  let formats: unknown;
  try {
    formats = JSON.parse(query.get('formats') ?? 'null');
  } catch {
    formats = null;
  }
  return {
    // Without `formats` the page keeps the language's formats, so it can show an old server with a region.
    country: formats ? readCountry(formats) : undefined,
    region: query.get('region'),
    currency: query.get('currency'),
    time_zone: query.get('tz'),
    measurement_system: system,
  };
}

function Row({ label, value }: { label: string; value: string }) {
  const id = useId();
  return (
    <div className="locale-demo-row">
      <dt id={id}>{label}</dt>
      <dd>
        <output aria-labelledby={id}>{value}</output>
      </dd>
    </div>
  );
}

function LanguageButtons() {
  const language = useLanguage();
  const setLanguage = useSetLanguage();
  const m = useMessage();
  const groupId = useId();
  return (
    <div role="group" aria-labelledby={groupId}>
      <Typography.Text id={groupId} strong>
        {m('localeDemo.language')}
      </Typography.Text>
      <Flex gap="small" wrap style={{ marginTop: 'var(--space-xs)' }}>
        <Button
          type={language === 'tr' ? 'primary' : 'default'}
          aria-pressed={language === 'tr'}
          onClick={() => setLanguage('tr')}
          lang="tr"
        >
          {/* ui-text-gate: allow sahip=AJA-3192 neden=Each language name is shown in its own language in every UI language */}
          Türkçe
        </Button>
        <Button
          type={language === 'en' ? 'primary' : 'default'}
          aria-pressed={language === 'en'}
          onClick={() => setLanguage('en')}
          lang="en"
        >
          {/* ui-text-gate: allow sahip=AJA-3192 neden=Each language name is shown in its own language in every UI language */}
          English
        </Button>
      </Flex>
    </div>
  );
}

/** A number field and a calendar in the country's format. */
function CountryFields() {
  const m = useMessage();
  const id = useId();
  const [amount, setAmount] = useState<number | UnreadNumber | null>(1234.5);
  const numberInput = useNumberInput({ value: amount, onChange: setAmount, precision: 2 });
  const unread = amount instanceof UnreadNumber;
  return (
    <>
      <Flex vertical gap="small">
        <Typography.Text strong>
          <label htmlFor={`${id}-amount`}>{m('localeDemo.amount')}</label>
        </Typography.Text>
        <InputNumber<number>
          id={`${id}-amount`}
          value={unread ? null : amount}
          precision={2}
          {...numberInput}
          aria-invalid={unread && amount.settled}
          {...(unread && amount.settled && { status: 'error' as const })}
          onChange={setAmount}
          style={{ width: '100%' }}
        />
        <output data-testid="amount-value">{unread ? '' : String(amount)}</output>
      </Flex>
      <Flex vertical gap="small">
        <Typography.Text strong>
          <label htmlFor={`${id}-due`}>{m('localeDemo.due')}</label>
        </Typography.Text>
        {/* The page has its own language context, so it also gives antd its own bundle, as `AppProviders` does. */}
        <ConfigProvider locale={useLocaleBundle().antd}>
          <DatePicker id={`${id}-due`} defaultValue={dayjs(DUE_DAY)} />
        </ConfigProvider>
      </Flex>
    </>
  );
}

function Summary() {
  const m = useMessage();
  const format = useFormat();
  const [draft, setDraft] = useState('');
  const draftId = useId();
  return (
    <Flex vertical gap="large" lang={format.intl}>
      <Typography.Title level={1} style={{ margin: 0 }}>
        {m('localeDemo.title')}
      </Typography.Title>
      <Typography.Paragraph style={{ margin: 0 }}>{m('localeDemo.intro')}</Typography.Paragraph>
      <LanguageButtons />
      <dl className="locale-demo-list">
        <Row label={m('localeDemo.amount')} value={format.currency(AMOUNT)} />
        <Row label={m('localeDemo.distance')} value={format.distance(ROAD_KM)} />
        <Row label={m('localeDemo.closes')} value={format.documentDateTime(CLOSES_AT)} />
        <Row label={m('localeDemo.due')} value={shortDate(format, DUE_DAY)} />
        <Row label={m('localeDemo.intl')} value={format.intl} />
      </dl>
      {format.country && <CountryFields />}
      <div>
        <Typography.Text strong>
          <label htmlFor={draftId}>{m('localeDemo.draft')}</label>
        </Typography.Text>
        <Input.TextArea
          id={draftId}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          autoSize={{ minRows: 3 }}
          style={{ marginTop: 'var(--space-xs)' }}
        />
      </div>
    </Flex>
  );
}

export default function LocaleDemoPage() {
  const [formatting] = useState(() =>
    formattingFromQuery(typeof window === 'undefined' ? '' : window.location.search),
  );
  return (
    <main
      style={{
        padding: 'var(--space-lg) var(--space-md)',
        maxWidth: 'var(--content-max-width)',
        marginInline: 'auto',
      }}
    >
      <LanguageProvider initialFormatting={formatting}>
        <Summary />
      </LanguageProvider>
    </main>
  );
}
