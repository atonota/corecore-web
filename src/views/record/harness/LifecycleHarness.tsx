import { useMemo, useState } from 'react';

import { AppProviders } from '@/app/AppProviders';

import { RecordApiError, type RecordDataAdapter, type RecordDocument, RecordView } from '../index';
import type { RecordThemeMode } from '../tokens';
import type { RecordLocale } from '../types';
import { HARNESS_META, HARNESS_RECORD } from './expenseFixture';

const META = { ...HARNESS_META, schema: { ...HARNESS_META.schema, is_submittable: true } };

/** Waits for the event `harness:finish`, so a test can look at the form while an action runs. */
const finished = () =>
  new Promise<void>((resolve) =>
    window.addEventListener('harness:finish', () => resolve(), { once: true }),
  );

/**
 * A record with the Submit, Cancel and Amend buttons. `result=forbidden` and `result=conflict` make
 * the actions fail. The page has the providers of the app: the dialog takes its sizes from them. `hold=1` keeps an action running until the event `harness:finish`.
 */
export function LifecycleHarness({
  params,
  locale,
  themeMode,
}: {
  params: URLSearchParams;
  locale: RecordLocale;
  themeMode: RecordThemeMode | undefined;
}) {
  const [name, setName] = useState(HARNESS_RECORD.name);
  const adapter = useMemo<RecordDataAdapter>(() => {
    const store: { record: RecordDocument } = { record: { ...HARNESS_RECORD, docstatus: 0 } };
    const act = async (change: Partial<RecordDocument>) => {
      if (params.get('hold') === '1') await finished();
      const result = params.get('result');
      if (result === 'forbidden') {
        throw new RecordApiError({ code: 'unauthorized', status: 403, message: 'Forbidden' });
      }
      if (result === 'conflict') {
        throw new RecordApiError({ code: 'conflict', status: 409, message: 'Conflict' });
      }
      store.record = { ...store.record, ...change };
      return store.record;
    };
    return {
      getDocTypeMeta: async () => META,
      getRecord: async () => store.record,
      searchLink: async () => [],
      submitRecord: () => act({ docstatus: 1 }),
      cancelRecord: () => act({ docstatus: 2 }),
      saveRecord: ({ data, name: saved }) =>
        act({ ...data, docstatus: 0, name: saved ?? `${store.record.name}-1` }),
    };
  }, [params]);
  return (
    <AppProviders initialLanguage={locale}>
      <RecordView
        doctype="Expense Claim"
        name={name}
        adapter={adapter}
        locale={locale}
        themeMode={themeMode}
        onAmended={(record) => setName(record.name)}
      />
    </AppProviders>
  );
}
