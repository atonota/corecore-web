import { Alert } from 'antd';
import { useMemo } from 'react';

import { createDocumentRecordAdapter, RecordView } from '@/views/record';

import { useModule } from '../context';
import { HR_SETTINGS_DOCTYPE, TENANT_BRANDING_DOCTYPE, TENANT_SETTINGS_DOCTYPE } from './doctypes';
import { settingsMessages, type SettingsMessageKey } from './messages';

/**
 * Tek kayıtlı ayar türünü kayıt formuyla açar (G-97). Form elle yazılmaz.
 * `RecordView` alanları, bölümleri ve doğrulamayı türün şemasından çizer (G-69, G-71).
 * Kaydın adı türün adıdır. Okuma ve yazma yetkisini sunucu her istekte denetler.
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

// Üç ayar sayfası tek parçada durur. Ayrı parçalar toplam JS sınırını gereksiz büyütür.
export function GeneralPage() {
  return <SettingsRecord doctype={TENANT_SETTINGS_DOCTYPE} titleKey="general" />;
}

export function BrandingPage() {
  return <SettingsRecord doctype={TENANT_BRANDING_DOCTYPE} titleKey="branding" />;
}

export function HrSettingsPage() {
  return <SettingsRecord doctype={HR_SETTINGS_DOCTYPE} titleKey="hr" />;
}
