import { Button, Flex, Input, Typography } from 'antd';
import { useId, useState } from 'react';

import {
  ContentText,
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
 * `tag` is the full language tag with `-u-` keywords (`language_tag`, CW-P9). Example: `en-GB-u-hc-h12`.
 * `content` is the content language of the record text (CW-P9). Example: `de`.
 * Without a query the page behaves like an old server: no new fields, fallback language `en-GB`.
 * The page has its own language context, so the session's boot data does not overwrite the query values.
 * The page text comes from the message catalogue (`localeDemo.*`, AJA-4105).
 */

const AMOUNT = 1234567.89;
const ROAD_KM = 42.195;
const CLOSES_AT = '2026-11-27T22:30:00Z';
const DUE_DAY = '2026-11-27';
/** Monday 23 November 2026. The week day names are counted from this day. */
const MONDAY = Date.UTC(2026, 10, 23);
/** A customer note written in German. It is record content, not UI text. */
const NOTE = 'Lieferung bis Freitag, Rückfragen bitte telefonisch.';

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

/** The language tag field. Applying the tag sets the language and the `-u-` preferences together. */
function LanguageTag({ initial }: { initial: string }) {
  const setLanguage = useSetLanguage();
  const m = useMessage();
  const [tag, setTag] = useState(initial);
  const tagId = useId();
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        setLanguage(tag);
      }}
    >
      <Typography.Text strong>
        <label htmlFor={tagId}>{m('localeDemo.tag')}</label>
      </Typography.Text>
      <Flex gap="small" wrap style={{ marginTop: 'var(--space-xs)' }}>
        <Input
          id={tagId}
          value={tag}
          onChange={(event) => setTag(event.target.value)}
          autoComplete="off"
          spellCheck={false}
          style={{ flex: '1 1 12em', minWidth: 0 }}
        />
        <Button htmlType="submit">{m('localeDemo.tagApply')}</Button>
      </Flex>
    </form>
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

function Summary({ tag }: { tag: string }) {
  const m = useMessage();
  const format = useFormat();
  const weekStart = new Intl.DateTimeFormat(format.intl, {
    weekday: 'long',
    timeZone: 'UTC',
  }).format(MONDAY + (format.firstDayOfWeek - 1) * 24 * 60 * 60 * 1000);
  const [draft, setDraft] = useState('');
  const draftId = useId();
  return (
    <Flex vertical gap="large" lang={format.intl}>
      <Typography.Title level={1} style={{ margin: 0 }}>
        {m('localeDemo.title')}
      </Typography.Title>
      <Typography.Paragraph style={{ margin: 0 }}>{m('localeDemo.intro')}</Typography.Paragraph>
      <LanguageButtons />
      <LanguageTag initial={tag} />
      <dl className="locale-demo-list">
        <Row label={m('localeDemo.amount')} value={format.currency(AMOUNT)} />
        <Row label={m('localeDemo.distance')} value={format.distance(ROAD_KM)} />
        <Row label={m('localeDemo.closes')} value={format.documentDateTime(CLOSES_AT)} />
        <Row label={m('localeDemo.time')} value={format.time(new Date(CLOSES_AT))} />
        <Row label={m('localeDemo.due')} value={format.date(DUE_DAY)} />
        <Row label={m('localeDemo.weekStart')} value={weekStart} />
        <Row label={m('localeDemo.intl')} value={format.intl} />
      </dl>
      <figure className="locale-demo-note">
        <figcaption>
          <Typography.Text strong>{m('localeDemo.note')}</Typography.Text>
        </figcaption>
        <ContentText as="p">{NOTE}</ContentText>
      </figure>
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
  const search = typeof window === 'undefined' ? '' : window.location.search;
  const [formatting] = useState(() => formattingFromQuery(search));
  const [query] = useState(() => new URLSearchParams(search));
  const tag = query.get('tag') ?? '';
  return (
    <main
      style={{
        padding: 'var(--space-lg) var(--space-md)',
        maxWidth: 'var(--content-max-width)',
        marginInline: 'auto',
      }}
    >
      <LanguageProvider
        initialLanguage={tag || undefined}
        initialFormatting={formatting}
        initialContentLanguage={query.get('content')}
      >
        <Summary tag={tag} />
      </LanguageProvider>
    </main>
  );
}
