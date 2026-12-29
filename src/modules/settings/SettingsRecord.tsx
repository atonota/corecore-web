import { Alert } from 'antd';
import { useMemo } from 'react';

import { useFormatting } from '@/app/locale';
import { useLocale } from '@/app/locale/language-context';
import { useLanguage, useMessage, type MessageKey } from '@/app/locale';
import { createDocumentRecordAdapter, RecordView } from '@/views/record';

import { useModule } from '../context';
import { Consent } from './Consent';
import { DensitySetting } from './DensitySetting';
import { TENANT_BRANDING_DOCTYPE, TENANT_SETTINGS_DOCTYPE } from './doctypes';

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
  titleKey: Extract<MessageKey, `modules.settings.${string}`>;
}) {
  const env = useModule();
  const formatting = useFormatting();
  const m = useMessage();
  const locale = useLanguage();
  const api = env?.client?.records;
  const adapter = useMemo(
    () => (api ? createDocumentRecordAdapter({ api, locale }) : undefined),
    [api, locale],
  );
  if (!adapter)
    return <Alert type="warning" showIcon role="alert" message={m('modules.settings.noClient')} />;
  return (
    <RecordView
      doctype={doctype}
      name={doctype}
      title={m(titleKey)}
      // The type has one record and the title names it. A path would only repeat the technical type name.
      breadcrumbs={[]}
      saveActionLabel={m('modules.settings.save')}
      locale={locale}
      formatting={formatting}
      adapter={adapter}
    />
  );
}

// The two settings pages live in one chunk. Separate chunks needlessly grow the total JS limit.
export function GeneralPage() {
  const request = useModule()?.client?.consent;
  const tag = useLocale();
  return (
    <>
      {request && <Consent request={request} tag={tag} />}
      <SettingsRecord doctype={TENANT_SETTINGS_DOCTYPE} titleKey="modules.settings.general" />
      {/* The density is the user's own display choice, not a tenant field (CW-P26). */}
      <DensitySetting />
    </>
  );
}

export function BrandingPage() {
  return <SettingsRecord doctype={TENANT_BRANDING_DOCTYPE} titleKey="modules.settings.branding" />;
}
