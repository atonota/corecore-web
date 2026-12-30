/**
 * Known Press values of the operator pages (CW-P37). Press sends English option names such as
 * `Active` or `Monthly`. The screen shows the catalogue text. An unknown value is shown as sent.
 */
import type { MessageKey } from '@/app/locale';

const SITE_STATUS: Readonly<Record<string, MessageKey>> = {
  Active: 'modules.site.status.active',
  Archived: 'modules.site.status.archived',
  Pending: 'modules.site.status.pending',
  Suspended: 'modules.site.status.suspended',
};

const INTERVAL: Readonly<Record<string, MessageKey>> = {
  Daily: 'operator.interval.daily',
  Monthly: 'operator.interval.monthly',
};

const SUPPORT_STATUS: Readonly<Record<string, MessageKey>> = {
  Accepted: 'operator.support.state.approved',
  Approved: 'operator.support.state.approved',
  Forfeited: 'operator.support.state.forfeited',
  Pending: 'operator.support.state.pending',
  Rejected: 'operator.support.state.rejected',
  Revoked: 'operator.support.state.revoked',
};

export type ValueKind = 'site' | 'interval' | 'support' | 'documentType';

const TABLES: Readonly<Record<ValueKind, Readonly<Record<string, MessageKey>>>> = {
  documentType: {
    Site: 'operator.sites.site',
    'Marketplace App': 'operator.subscriptions.marketplaceApp',
  },
  site: SITE_STATUS,
  interval: INTERVAL,
  support: SUPPORT_STATUS,
};

/**
 * AI contract: returns the catalogue text of a known value, the value itself when it is unknown,
 * and `null` when Press sent nothing. Press option names are matched as written.
 */
export function valueText(
  m: (key: MessageKey) => string,
  kind: ValueKind,
  value: string | null,
): string | null {
  if (value === null) return null;
  const table = TABLES[kind];
  const key = Object.hasOwn(table, value) ? table[value] : undefined;
  return key ? m(key) : value;
}
