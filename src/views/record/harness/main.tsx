/**
 * Record screen harness page. Only for development and browser tests.
 *
 * TEMPORARY: once the `src/design` and `src/app` provider of the `foundation` work merge into
 * `main`, this page will use the shared theme provider.
 */
import '@fontsource-variable/outfit';
import '@fontsource/jetbrains-mono/400.css';

import { StrictMode, useState } from 'react';

import { resolveLanguage, textMatches } from '@/app/locale';
import { sampleBootstrap } from '@/mocks/fixtures';

import { createRoot } from 'react-dom/client';
import { EMPTY_LEAVE_CONTEXT, LEAVE_CONTEXT, LEAVE_META } from './leaveFixture';
import { CHECKBOX_META } from './checkboxFixture';
import { HARNESS_META, HARNESS_RECORD } from './expenseFixture';
import { createDocumentRecordAdapter } from '../adapter';

import { RecordApiError, type RecordDataAdapter, RecordView } from '../index';

/**
 * The test page shows the sample session. Its texts and labels are Turkish, so the page uses the
 * sample user's language, not the fallback language. The fallback language became English (AJA-1413).
 * `?lang=en` opens the English text (CW-P5).
 */
const HARNESS_LANGUAGE = resolveLanguage(
  new URLSearchParams(window.location.search).get('lang') ?? sampleBootstrap.user.language,
);

export function HarnessApp() {
  const params = new URLSearchParams(window.location.search);
  const themeMode = params.get('theme') === 'dark' ? 'dark' : 'light';
  const scenario = params.get('scenario') ?? 'ready';
  const isLeave = scenario === 'leave' || scenario === 'leave-prefill';
  // Exercise the production mapper with a fake shared client. No network request is made.
  const contextAdapter = createDocumentRecordAdapter({
    api: {
      requestDocument: async (request) => {
        if (
          request.method !== 'GET' ||
          request.path !== '/api/method/hrms_tr.api.get_leave_request_context'
        ) {
          throw new Error('Unexpected harness request');
        }
        const context = params.get('context');
        if (context === 'network') {
          throw new RecordApiError({ code: 'network', message: 'Context request failed' });
        }
        if (context === 'forbidden' || context === 'unauthenticated') {
          throw new RecordApiError({
            code: 'unauthorized',
            status: context === 'forbidden' ? 403 : 401,
            message: 'Context request failed',
          });
        }
        if (context === 'validation') {
          throw new RecordApiError({ code: 'validation', status: 417, message: 'Invalid request' });
        }
        const message =
          context === 'empty'
            ? EMPTY_LEAVE_CONTEXT
            : context === 'zero'
              ? { ...LEAVE_CONTEXT, leave_balance: 0 }
              : context === 'no-allocation'
                ? {
                    ...LEAVE_CONTEXT,
                    leave_type: null,
                    leave_balance: null,
                    sources: { ...LEAVE_CONTEXT.sources, leave_type: null, leave_balance: null },
                  }
                : LEAVE_CONTEXT;
        return { ok: true, status: 200, etag: undefined, body: { message } };
      },
    },
  });
  const [linkFailOnce, setLinkFailOnce] = useState(params.get('linkError') === '1');
  const [currentIndex, setCurrentIndex] = useState(3);
  const [assistCalls, setAssistCalls] = useState(0);

  const adapter: RecordDataAdapter = {
    getDocTypeMeta: async () =>
      scenario === 'checkbox' ? CHECKBOX_META : isLeave ? LEAVE_META : HARNESS_META,
    getNewRecordContext:
      scenario === 'leave-prefill' ? contextAdapter.getNewRecordContext : undefined,
    getRecord: async () => {
      if (scenario === 'error') {
        throw new RecordApiError({
          code: 'network',
          message: 'Sunucuya ulaşılamadı.',
        });
      }
      if (scenario === 'unauthorized') {
        throw new RecordApiError({
          code: 'unauthorized',
          status: 403,
          message: 'Bu kaydı görüntüleme yetkiniz bulunmuyor.',
        });
      }
      return HARNESS_RECORD;
    },
    saveRecord: async (saveParams) => ({
      ...HARNESS_RECORD,
      ...saveParams.data,
      modified: '2026-11-22 10:15:00.000001',
    }),
    searchLink: async ({ txt }) => {
      if (linkFailOnce) {
        setLinkFailOnce(false);
        throw new RecordApiError({
          code: 'network',
          message: 'Arama sunucusuna ulaşılamadı.',
        });
      }
      const all = [
        { value: 'DEP-ENG', label: 'Mühendislik', description: 'Yazılım geliştirme' },
        { value: 'DEP-OPS', label: 'Operasyon', description: 'Saha operasyonları' },
      ];
      return all.filter((item) => textMatches(item.label, txt ?? ''));
    },
  };

  return (
    <main data-assist-calls={assistCalls}>
      {scenario === 'checkbox' ? (
        <RecordView
          doctype={CHECKBOX_META.schema.name}
          createMode
          adapter={adapter}
          themeMode={themeMode}
          locale={HARNESS_LANGUAGE}
          breadcrumbs={[]}
        />
      ) : isLeave ? (
        <RecordView
          doctype="Leave Application"
          title="Yeni izin talebi"
          saveActionLabel="Talebi gönder"
          createMode
          adapter={adapter}
          themeMode={themeMode}
          locale={HARNESS_LANGUAGE}
          breadcrumbs={[]}
          {...(params.get('assist') === '1'
            ? { onAssistField: () => setAssistCalls((count) => count + 1) }
            : {})}
        />
      ) : (
        <RecordView
          doctype="Expense Claim"
          {...(scenario === 'empty' ? {} : { name: `HR-EXP-000${currentIndex}` })}
          adapter={adapter}
          themeMode={themeMode}
          locale={HARNESS_LANGUAGE}
          navigator={{
            currentIndex,
            totalCount: 1284,
            onNavigate: (next) => setCurrentIndex(next),
          }}
        />
      )}
    </main>
  );
}

const root = document.getElementById('root');
if (!root) {
  throw new Error('Kök öğe bulunamadı: #root');
}

createRoot(root).render(
  <StrictMode>
    <HarnessApp />
  </StrictMode>,
);
