import { http, HttpResponse } from 'msw';
import { closedPurposes, type Purposes } from '@/api/client';

const path = '*/api/method/platform_core.identity.consent_preferences.';
let saved: Purposes | undefined;
export function resetConsent() {
  saved = undefined;
}
function reply(withdrawn = false) {
  return HttpResponse.json({
    message: {
      consent_id: 'example_consent_record_01',
      has_record: !!saved,
      purposes: saved ?? closedPurposes,
      updated_at: saved ? new Date().toISOString() : null,
      withdrawn_at: withdrawn ? new Date().toISOString() : null,
    },
  });
}
export const consentHandlers = [
  http.get(path + 'get_preferences', () => reply()),
  http.post(path + 'save_preferences', async ({ request }) => {
    const body = (await request.json()) as { preferences: Purposes };
    saved = body.preferences;
    return reply();
  }),
  http.post(path + 'withdraw_consent', () => {
    saved = closedPurposes;
    return reply(true);
  }),
];
