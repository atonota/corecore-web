import { http, type HttpHandler, type JsonBodyType } from 'msw';

import type { ConductorAnswer } from '@/api/conductor-client';

/** Fake conductor replies for the mock server and the tests (CW-P53). No server sent them. */
export type ConductorScenario = 'two' | 'closed' | 'write';

const DIGEST = 'a'.repeat(64);

const done = (task: string, specialist: string) => ({
  task,
  specialist,
  used_specialist: specialist,
  kind: 'read' as const,
  status: 'done' as const,
  attempts: 1,
  used_fallback: false,
  reason_code: null,
});

export function conductorReply(scenario: ConductorScenario): ConductorAnswer {
  const base = {
    conversation_id: DIGEST,
    language: 'tr',
    steps: ['understand', 'plan', 'select', 'run', 'verify', 'answer'] as ConductorAnswer['steps'],
    missing: [],
    proposals: [],
    stopped: null,
  };
  if (scenario === 'closed') {
    return {
      ...base,
      status: 'partial',
      answer: 'Bu ay satış 120.000 TL. Stok bilgisi eksik kaldı.',
      specialists: [
        done('sales', 'sales_reader'),
        {
          task: 'stock',
          specialist: 'stock_reader',
          used_specialist: null,
          kind: 'read',
          status: 'skipped',
          attempts: 0,
          used_fallback: false,
          reason_code: 'specialist_disabled',
        },
      ],
      missing: [
        {
          task: 'stock',
          specialist: 'stock_reader',
          reason_code: 'specialist_disabled',
          message: 'Stok uzmanı kapalı. Stok bilgisi alınamadı.',
        },
      ],
    };
  }
  if (scenario === 'write') {
    return {
      ...base,
      status: 'answered',
      answer: 'İzin bitişini bir gün öne alan bir öneri açtım. Onayınızı bekliyor.',
      specialists: [{ ...done('leave', 'leave_writer'), kind: 'write', status: 'proposed' }],
      proposals: [
        {
          status: 'approval_required',
          proposal_id: 'PRP-0001',
          risk_level: 'R1',
          preview: {
            action: 'update',
            summary: 'İzin kaydının bitiş tarihi değişir.',
            changes: [{ fieldname: 'to_date', old: '12.12.2026', new: '11.12.2026' }],
          },
          expires_at: '2099-01-01T00:00:00+00:00',
        },
      ],
    };
  }
  return {
    ...base,
    status: 'answered',
    answer: 'Bu ay satış 120.000 TL. Depoda 42 ürün var.',
    specialists: [done('sales', 'sales_reader'), done('stock', 'stock_reader')],
    report: { status: 'answered', name: 'Sales Summary' },
  };
}

/** Picks the fake reply from the message: a "closed" word, a "change" word (English or Turkish), else two specialists. */
export function conductorScenario(text: string): ConductorScenario {
  if (/kapalı|closed/i.test(text)) return 'closed';
  if (/değiştir|change/i.test(text)) return 'write';
  return 'two';
}

/** `ask_conductor` of the mock server. A message with "bekle" or "wait" never ends, so it can be stopped. */
export function conductorHandlers(
  guard: (request: Request, options: { write: boolean }) => Response | undefined,
  message: (body: JsonBodyType) => Response,
): HttpHandler[] {
  return [
    http.post('*/api/method/platform_core.api.ai.ask_conductor', async ({ request }) => {
      const denied = guard(request, { write: true });
      if (denied) return denied;
      const body = (await request.json()) as { message?: unknown };
      const text = typeof body.message === 'string' ? body.message : '';
      if (/bekle|wait/i.test(text)) return new Promise<never>(() => undefined);
      return message(conductorReply(conductorScenario(text)) as unknown as JsonBodyType);
    }),
  ];
}
