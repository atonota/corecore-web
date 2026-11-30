import { afterEach, describe, expect, it, vi } from 'vitest';

import { createMockTransport } from './mockTransport';
import type { AgentRequest } from './types';

const request: AgentRequest = {
  intent: 'message',
  message: { role: 'user', text: 'Geciken siparişleri bul' },
  history: [],
};

/**
 * Okur akışı bırakınca akış kapanır. Bekleyen zamanlayıcı kapanmış akışa dokunmamalıdır.
 * Dokunursa zamanlayıcı hata fırlatır. Vitest bu hatayı "Unhandled error" diye yazar (AJA-2972).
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
