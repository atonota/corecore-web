import { describe, expect, it } from 'vitest';

import { studioStrings } from '../studio/strings';
import { planEvents } from './mockTransport';
import type { AgentRequest } from './types';

/** Block types the mock server sends for a typed question. */
function blockTypes(text: string): string[] {
  const request: AgentRequest = {
    intent: 'message',
    message: { role: 'user', text },
    history: [],
  };
  return planEvents(request).flatMap((event) =>
    event.type === 'ui' ? (event.blocks as { type: string }[]).map((block) => block.type) : [],
  );
}

// The welcome prompts and the "/" commands send their own text. The mock server must
// recognise that text in every UI language (AJA-4031).
describe('mock server: ready prompts in every UI language', () => {
  const tr = studioStrings('tr').prompts;
  const en = studioStrings('en').prompts;
  const prompts = ['reportWeek', 'reportMonth', 'ordersLate', 'ordersRule'] as const;

  it.each(prompts)('answers the English "%s" prompt like the Turkish one', (key) => {
    expect(blockTypes(tr[key])).not.toEqual(['choices']);
    expect(blockTypes(en[key])).toEqual(blockTypes(tr[key]));
  });

  it('does not take a part of a longer word for a keyword', () => {
    expect(blockTypes('Translate this template')).toEqual(['choices']);
  });
});
