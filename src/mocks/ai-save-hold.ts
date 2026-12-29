// CW-P75: holds the AI connection save until a browser test releases it.
// The mock server runs in the browser, so Playwright cannot delay the request itself. The test
// picks a scenario in `sessionStorage` and calls the mock-only release endpoint below.
import { http, HttpResponse } from 'msw';

/**
 * `hold`: the answer waits for the release, then succeeds.
 * `unknown`: the answer waits, the record is written, then the answer is a 503 (outcome unknown).
 */
export type AiSaveHoldMode = 'off' | 'hold' | 'unknown';

let mode: AiSaveHoldMode = 'off';
let waiting: (() => void)[] = [];

export function setAiSaveHold(next: AiSaveHoldMode): void {
  mode = next;
}

export function resetAiSaveHold(): void {
  mode = 'off';
  for (const release of waiting) release();
  waiting = [];
}

/** Waits for the release when a hold scenario is on. Returns the mode the answer must follow. */
export async function holdAiSave(): Promise<AiSaveHoldMode> {
  const current = mode;
  if (current !== 'off') await new Promise<void>((release) => waiting.push(release));
  return current;
}

export const aiSaveHoldHandlers = [
  // Mock-only test endpoint. It releases every held save and reports how many were waiting.
  http.post('*/__mock/saglayici/birak', () => {
    const released = waiting;
    waiting = [];
    for (const release of released) release();
    return HttpResponse.json({ released: released.length });
  }),
];
