import { ConfigProvider, DatePicker, Flex, Input, Typography } from 'antd';
import dayjs from 'dayjs';
import { useId, useState, type ReactNode } from 'react';

import { Select } from '@/components/controls';

import {
  LanguageProvider,
  UI_LOCALES,
  useApplyLocale,
  useFormat,
  useLocale,
  useLocaleBundle,
  useMessage,
  useTextDirection,
  type LocaleTag,
  type MeasurementSystem,
  type SiteFormatting,
} from './locale';

import './LocaleDemoPage.css';

/**
 * Locale demo page (AJA-1770, CW-P6). Opens at `/_demo/locale` only in the e2e build.
 * The query string stands in for the boot data's `locale` fields:
 * `locale`, `region`, `currency` (`transaction_currency`), `tz` (`time_zone`) and `measurement` (`measurement_system`).
 * Without a query the page behaves like an old server: no new fields, fallback language `en-GB`.
 * The page has its own language context, so the session's boot data does not overwrite the query values.
 * The page text comes from the message catalogue (`localeDemo.*`, AJA-4105).
 */

const AMOUNT = 1234567.89;
const ROAD_KM = 42.195;
const CLOSES_AT = '2026-11-27T22:30:00Z';
const DUE_DAY = '2026-11-27';

/** Reads the demo boot data from the query string. Unknown values are left out. */
function demoQuery(search: string): {
  initialLanguage: string | undefined;
  formatting: SiteFormatting;
} {
  const query = new URLSearchParams(search);
  const measurement = query.get('measurement');
  const system: MeasurementSystem | undefined =
    measurement === 'metric' || measurement === 'imperial' ? measurement : undefined;
  return {
    initialLanguage: query.get('locale') ?? undefined,
    formatting: {
      region: query.get('region'),
      currency: query.get('currency'),
      time_zone: query.get('tz'),
      measurement_system: system,
    },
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

function LanguagePicker() {
  const locale = useLocale();
  const applyLocale = useApplyLocale();
  const m = useMessage();
  const selectId = useId();
  return (
    <div className="locale-demo-field">
      <Typography.Text strong>
        <label htmlFor={selectId}>{m('localeDemo.language')}</label>
      </Typography.Text>
      <Select<LocaleTag>
        id={selectId}
        className="locale-demo-select"
        listHeight={180}
        virtual={false}
        value={locale}
        onSelect={applyLocale}
        labelRender={({ label, value }) =>
          label ?? (
            <span lang={String(value)}>{UI_LOCALES.find(({ tag }) => tag === value)?.name}</span>
          )
        }
        options={UI_LOCALES.map(({ tag, name }) => ({
          value: tag,
          label: <span lang={tag}>{name}</span>,
        }))}
      />
    </div>
  );
}

function Summary() {
  const m = useMessage();
  const format = useFormat();
  const [draft, setDraft] = useState('');
  const [selectedDay, setSelectedDay] = useState(() => dayjs(DUE_DAY));
  const draftId = useId();
  const pickerId = useId();
  return (
    <Flex vertical gap="large" lang={format.intl}>
      <Typography.Title level={1} style={{ margin: 0 }}>
        {m('localeDemo.title')}
      </Typography.Title>
      <Typography.Paragraph style={{ margin: 0 }}>{m('localeDemo.intro')}</Typography.Paragraph>
      <LanguagePicker />
      <dl className="locale-demo-list">
        <Row label={m('localeDemo.amount')} value={format.currency(AMOUNT)} />
        <Row label={m('localeDemo.distance')} value={format.distance(ROAD_KM)} />
        <Row label={m('localeDemo.closes')} value={format.documentDateTime(CLOSES_AT)} />
        <Row label={m('localeDemo.due')} value={format.date(DUE_DAY)} />
        <Row label={m('localeDemo.intl')} value={format.intl} />
      </dl>
      <div className="locale-demo-field">
        <Typography.Text strong>
          <label htmlFor={pickerId}>{m('localeDemo.due')}</label>
        </Typography.Text>
        <DatePicker
          id={pickerId}
          className="locale-demo-picker"
          value={selectedDay}
          onChange={(next) => {
            if (next) setSelectedDay(next);
          }}
          allowClear={false}
        />
      </div>
      <div className="locale-demo-field">
        <Typography.Text strong>
          <label htmlFor={draftId}>{m('localeDemo.draft')}</label>
        </Typography.Text>
        <Input.TextArea
          id={draftId}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          autoSize={{ minRows: 3 }}
        />
      </div>
    </Flex>
  );
}

function DemoAntdLocaleScope({ children }: { children: ReactNode }) {
  const { antd } = useLocaleBundle();
  const direction = useTextDirection();
  return (
    <ConfigProvider locale={antd} direction={direction}>
      {children}
    </ConfigProvider>
  );
}

export default function LocaleDemoPage() {
  const [{ initialLanguage, formatting }] = useState(() =>
    demoQuery(typeof window === 'undefined' ? '' : window.location.search),
  );
  return (
    <main className="locale-demo-page">
      <LanguageProvider initialLanguage={initialLanguage} initialFormatting={formatting}>
        <DemoAntdLocaleScope>
          <Summary />
        </DemoAntdLocaleScope>
      </LanguageProvider>
    </main>
  );
}
