/**
 * Screen text of the "AI providers" page (GILT decision, CW-P4).
 * The text lives in the shared catalogue under the `providers.` prefix.
 * Provider, category and field labels are not in the catalogue. The server catalogue supplies them.
 */
import { useMemo } from 'react';

import type { AppLanguage } from '@/app/locale/language';
import { translate, type MessageKey } from '@/app/locale/messages';

import { useModule } from '../context';

/** Copy field to catalogue key. A status field is named after the status itself. */
const KEYS = {
  title: 'providers.title',
  intro: 'providers.intro',
  connections: 'providers.connections',
  noConnections: 'providers.noConnections',
  add: 'providers.add',
  closeForm: 'providers.closeForm',
  formTitle: 'providers.formTitle',
  category: 'providers.category',
  categoryPlaceholder: 'providers.categoryPlaceholder',
  provider: 'providers.provider',
  providerPlaceholder: 'providers.providerPlaceholder',
  account: 'providers.account',
  newAccount: 'providers.newAccount',
  existingAccountNote: 'providers.existingAccountNote',
  required: 'providers.required',
  optional: 'providers.optional',
  secretNote: 'providers.secretNote',
  save: 'providers.save',
  saving: 'providers.saving',
  saved: 'providers.saved',
  notCheckedYet: 'providers.notCheckedYet',
  savingNote: 'providers.savingNote',
  saveStatusLabel: 'providers.saveStatusLabel',
  saveResultLabel: 'providers.saveResultLabel',
  connectionName: 'providers.connectionName',
  check: 'providers.check',
  checking: 'providers.checking',
  resultLabel: 'providers.resultLabel',
  fieldInvalid: 'providers.fieldInvalid',
  formInvalid: 'providers.formInvalid',
  status: 'providers.status',
  checkedAt: 'providers.checkedAt',
  neverChecked: 'providers.neverChecked',
  providerColumn: 'providers.providerColumn',
  accountColumn: 'providers.accountColumn',
  unknownProvider: 'providers.unknownProvider',
  catalogForbidden: 'providers.catalogForbidden',
  not_checked: 'providers.notChecked',
  connected: 'providers.connected',
  connectedNote: 'providers.connectedNote',
  invalid_credentials: 'providers.invalidCredentials',
  permission_denied: 'providers.permissionDenied',
  quota_exceeded: 'providers.quotaExceeded',
  network_error: 'providers.networkError',
  provider_error: 'providers.providerError',
  endpoint_not_approved: 'providers.endpointNotApproved',
  configuration_error: 'providers.configurationError',
  tooFrequent: 'providers.tooFrequent',
  checkFailed: 'providers.checkFailed',
  saveTooFrequent: 'providers.saveTooFrequent',
  saveUncertain: 'providers.saveUncertain',
  saveRejected: 'providers.saveRejected',
  saveConflict: 'providers.saveConflict',
  loadFailed: 'providers.loadFailed',
} as const satisfies Record<string, MessageKey>;

export type ProviderCopyKey = keyof typeof KEYS;
export type ProviderCopy = Record<ProviderCopyKey, string>;

/** The page texts in a language. */
export function providerCopy(language: AppLanguage): ProviderCopy {
  return Object.fromEntries(
    Object.entries(KEYS).map(([field, key]) => [field, translate(language, key)]),
  ) as ProviderCopy;
}

export function useProviderCopy(): ProviderCopy {
  const language = useModule()?.locale ?? 'tr';
  return useMemo(() => providerCopy(language), [language]);
}
