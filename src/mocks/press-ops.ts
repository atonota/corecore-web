// Sample Press operator endpoints (CW-P37). Paths and bodies follow
// `contracts/openapi/press_tr.openapi.yaml`: `press_tr.api.ops.search_customers` and
// `press_tr.api.ops.customer_overview`, both with `billingOperatorSession`.
// The answer function is pure. Unit tests use it as the fake Press server; the browser mock server
// wraps it in MSW handlers. The real Press server is never reached. All names are made up.
import { http, HttpResponse } from 'msw';

/**
 * The operator role of the sample session. The sample Press server accepts only this role, as
 * the real one accepts only its billing operator role (`billingOperatorSession`).
 */
export const SESSION_OPERATOR_ROLE = 'platform-operator';

export const OPS_METHODS = {
  search: 'press_tr.api.ops.search_customers',
  overview: 'press_tr.api.ops.customer_overview',
} as const;

/** Contract-shaped `customer_overview` messages, keyed by team name. */
export const sampleOperatorCustomers = {
  'team-ornek-yazilim': {
    team: {
      name: 'team-ornek-yazilim',
      title: 'Örnek Yazılım A.Ş.',
      enabled: true,
      country: 'Turkey',
      currency: 'TRY',
    },
    sites: [
      {
        name: 'site-a.example.test',
        status: 'Active',
        plan: 'plan-business',
        trial_end_date: null,
        modules: ['crm', 'helpdesk'],
      },
      {
        name: 'site-b.example.test',
        status: 'Suspended',
        plan: null,
        trial_end_date: '2026-12-31',
        modules: [],
      },
    ],
    has_more_sites: false,
    paid_plan: { plan: 'plan-business', period_end: '2027-01-31' },
    subscriptions: [
      {
        name: 'SUB-0001',
        document_type: 'Site',
        document_name: 'site-a.example.test',
        site: 'site-a.example.test',
        plan: 'plan-business',
        interval: 'Monthly',
      },
      {
        name: 'SUB-0002',
        document_type: 'Marketplace App',
        document_name: 'helpdesk',
        site: 'site-a.example.test',
        plan: null,
        interval: null,
      },
    ],
    has_more_subscriptions: false,
    collection_stage: 'overdue',
    support_records: [
      {
        name: 'SA-0001',
        status: 'Approved',
        administrator: false,
        requested_at: '2026-12-20T09:00:00Z',
        approved_at: '2026-12-20T09:05:00Z',
        expires_at: '2026-12-21T09:05:00Z',
      },
    ],
  },
  'team-ornek-lojistik': {
    team: {
      name: 'team-ornek-lojistik',
      title: 'Örnek Lojistik',
      enabled: false,
      country: null,
      currency: null,
    },
    sites: [
      {
        name: 'shop-c.example.test',
        status: 'Active',
        plan: null,
        trial_end_date: null,
        modules: [],
      },
    ],
    has_more_sites: false,
    paid_plan: null,
    subscriptions: [],
    has_more_subscriptions: false,
    collection_stage: 'clear',
    support_records: [],
  },
} as const;

type SampleTeam = keyof typeof sampleOperatorCustomers;

export interface PressOpsAnswer {
  status: 200 | 403 | 404 | 417;
  body: unknown;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const fail = (status: 403 | 404 | 417, excType: string): PressOpsAnswer => ({
  status,
  body: { exc_type: excType },
});

function search(body: Record<string, unknown>): PressOpsAnswer {
  const query = typeof body['query'] === 'string' ? body['query'].trim() : '';
  const limit = body['limit'] ?? 20;
  const start = body['start'] ?? 0;
  const letters = query.replace(/[%\\]/g, '').replace(/[^\p{L}\p{N}]/gu, '');
  if (
    Array.from(letters).length < 2 ||
    Array.from(query).length > 140 ||
    typeof limit !== 'number' ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 50 ||
    typeof start !== 'number' ||
    !Number.isInteger(start) ||
    start > 10000 ||
    start < 0
  ) {
    return fail(417, 'ValidationError');
  }
  const needle = query.toLocaleLowerCase('tr');
  const rows = Object.values(sampleOperatorCustomers)
    .filter(
      ({ team }) =>
        team.name.toLocaleLowerCase('tr').includes(needle) ||
        (team.title ?? '').toLocaleLowerCase('tr').includes(needle),
    )
    .map(({ team, sites }) => ({
      team: team.name,
      title: team.title,
      enabled: team.enabled,
      site_count: sites.filter((s) => (s.status as string) !== 'Archived').length,
    }))
    .sort((a, b) => a.team.localeCompare(b.team));
  return {
    status: 200,
    body: {
      message: {
        customers: rows.slice(start, start + limit),
        has_next_page: start + limit < rows.length,
      },
    },
  };
}

/**
 * Answers one operator call as Press would. `roles` are the caller's roles.
 * A caller without the operator role gets 403 and no data.
 */
export function answerPressOps(
  method: string,
  body: unknown,
  roles: readonly string[],
): PressOpsAnswer {
  if (!roles.includes(SESSION_OPERATOR_ROLE)) return fail(403, 'PermissionError');
  const input = isRecord(body) ? body : {};
  if (method === OPS_METHODS.search) return search(input);
  if (method === OPS_METHODS.overview) {
    const team = input['team'];
    if (typeof team !== 'string' || !team.trim() || Array.from(team).length > 140)
      return fail(417, 'ValidationError');
    if (!Object.hasOwn(sampleOperatorCustomers, team)) return fail(404, 'DoesNotExistError');
    return { status: 200, body: { message: sampleOperatorCustomers[team as SampleTeam] } };
  }
  return fail(404, 'DoesNotExistError');
}

/** MSW handlers on the panel origin. The shared API client sends the session and CSRF header. */
export function pressOpsHandlers(roles: () => readonly string[], csrfToken: string) {
  return Object.values(OPS_METHODS).map((method) =>
    http.post(`*/api/method/${method}`, async ({ request }) => {
      if (request.headers.get('X-Frappe-CSRF-Token') !== csrfToken) {
        return HttpResponse.json({ exc_type: 'CSRFTokenError' }, { status: 400 });
      }
      const body: unknown = await request.json().catch(() => null);
      const answer = answerPressOps(method, body, roles());
      return HttpResponse.json(answer.body as Record<string, unknown>, { status: answer.status });
    }),
  );
}
