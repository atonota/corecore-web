import { afterEach, describe, expect, it, vi } from 'vitest';

import { studioStrings } from '../studio/strings';
import { createMockTransport, planEvents } from './mockTransport';
import type { AgentRequest } from './types';

const request: AgentRequest = {
  intent: 'message',
  message: { role: 'user', text: 'Geciken siparişleri bul' },
  history: [],
};

/**
 * The stream closes when the reader releases it. A pending timer must not touch the closed stream.
 * If it does, the timer throws. Vitest reports this error as "Unhandled error" (AJA-2972).
 */
describe('createMockTransport, okur akışı bırakınca', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('iptal edilmiş istekte bekleyen zamanlayıcı akışı yeniden kapatmaz', async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    controller.abort();
    const stream = await createMockTransport({ delayMs: 5 })(request, controller.signal);
    await stream.cancel();
    expect(() => vi.advanceTimersByTime(50)).not.toThrow();
  });

  it('okur akışı bırakınca bekleyen zamanlayıcı yeni olay yazmaz', async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const stream = await createMockTransport({ delayMs: 5 })(request, controller.signal);
    await stream.cancel();
    expect(() => vi.advanceTimersByTime(50)).not.toThrow();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('okur akışı bıraktıktan sonra gelen iptal hata fırlatmaz', async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const errors: unknown[] = [];
    const onError = (error: unknown) => errors.push(error);
    process.on('uncaughtException', onError);
    try {
      const stream = await createMockTransport({ delayMs: 5 })(request, controller.signal);
      await stream.cancel();
      controller.abort();
      vi.advanceTimersByTime(50);
      vi.useRealTimers();
      await new Promise((resolve) => setTimeout(resolve, 0));
    } finally {
      process.off('uncaughtException', onError);
    }
    expect(errors).toEqual([]);
  });

  it('akış bırakılmazsa olayları sırayla verir ve kapanır', async () => {
    const stream = await createMockTransport({ delayMs: 1 })(request, new AbortController().signal);
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let text = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
    }
    expect(text).toContain('"type":"done"');
  });
});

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
