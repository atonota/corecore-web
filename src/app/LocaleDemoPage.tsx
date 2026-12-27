import { Button, Flex, Input, Typography } from 'antd';
import { useId, useState } from 'react';

import {
  LanguageProvider,
  useFormat,
  useLanguage,
  useMessage,
  useSetLanguage,
  type MeasurementSystem,
  type SiteFormatting,
} from './locale';

import './LocaleDemoPage.css';

/**
 * Locale demo page (AJA-1770). Opens at `/_demo/locale` only in the e2e build.
 * The query string stands in for the boot data's `locale` fields:
 * `region`, `currency` (`transaction_currency`), `tz` (`time_zone`) and `measurement` (`measurement_system`).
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
  return {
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
        <Row label={m('localeDemo.due')} value={format.date(DUE_DAY)} />
        <Row label={m('localeDemo.intl')} value={format.intl} />
      </dl>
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
