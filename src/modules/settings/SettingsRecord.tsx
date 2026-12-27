import { Alert } from 'antd';
import { useMemo } from 'react';

import { createDocumentRecordAdapter, RecordView } from '@/views/record';

import { useModule } from '../context';
import { DensitySetting } from './DensitySetting';
import { HR_SETTINGS_DOCTYPE, TENANT_BRANDING_DOCTYPE, TENANT_SETTINGS_DOCTYPE } from './doctypes';
import { settingsMessages, type SettingsMessageKey } from './messages';

/**
 * Opens a single-record settings type with the record form (G-97). The form is not hand-written.
 * `RecordView` draws fields, sections and validation from the type's schema (G-69, G-71).
 * The record name is the type name. The server checks read and write permission on every request.
 */
export function SettingsRecord({
  doctype,
  titleKey,
}: {
  doctype: string;
  titleKey: SettingsMessageKey;
}) {
  const env = useModule();
  const locale = env?.locale ?? 'tr';
  const copy = settingsMessages[locale];
  const api = env?.client?.records;
  const adapter = useMemo(
    () => (api ? createDocumentRecordAdapter({ api, locale }) : undefined),
    [api, locale],
  );
  if (!adapter) return <Alert type="warning" showIcon role="alert" message={copy.noClient} />;
  return (
    <RecordView
      doctype={doctype}
      name={doctype}
      title={copy[titleKey]}
      saveActionLabel={copy.save}
      locale={locale}
      adapter={adapter}
    />
  );
}

// The three settings pages live in one chunk. Separate chunks needlessly grow the total JS limit.
export function GeneralPage() {
  return (
    <>
      <SettingsRecord doctype={TENANT_SETTINGS_DOCTYPE} titleKey="general" />
      {/* The density is the user's own display choice, not a tenant field (CW-P26). */}
      <DensitySetting />
    </>
  );
}

export function BrandingPage() {
  return <SettingsRecord doctype={TENANT_BRANDING_DOCTYPE} titleKey="branding" />;
}

export function HrSettingsPage() {
  return <SettingsRecord doctype={HR_SETTINGS_DOCTYPE} titleKey="hr" />;
}
