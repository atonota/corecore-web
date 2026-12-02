// Request order on the list screen (AJA-1773). Delays come from the mock server (MSW).
// Tests do not sleep: each delayed response waits for a promise the test releases.
// The late request ignores its abort signal. So the old answer really reaches the screen code.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { mockServer } from '@/mocks/node';
import { resetMockState } from '@/mocks/handlers';
import { CollectionView } from './CollectionView';
import { sampleDefinition } from './sample';
import { sampleSource } from './test-support/api';
import type { CollectionSource, ListRequest } from './types';

const LIST = '*/api/v2/document/:doctype';

function deferred() {
  let release: () => void = () => undefined;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

function rows(title: string) {
  return HttpResponse.json({
    data: [{ name: `ID ${title}`, title, status: 'Açık', amount: 1 }],
    has_next_page: false,
  });
}

beforeAll(() => {
  mockServer.listen({ onUnhandledFrame: 'error' });
});
afterEach(() => {
  cleanup();
  mockServer.resetHandlers();
  resetMockState();
});
afterAll(() => {
  mockServer.close();
});

/**
 * Holds back the first request that `isLate` picks. The held request ignores its abort signal.
 * After `release()`, the request reads the mock server and its answer reaches the view.
 * `release()` resolves after the view's code has handled that answer or error.
 * `signal` is the abort signal the view gave to the held request.
 */
function holdFirst(isLate: (request: ListRequest) => boolean) {
  const base = sampleSource();
  const gate = deferred();
  const started = deferred();
  let late: Promise<unknown> | undefined;
  let heldSignal: AbortSignal | undefined;
  const source: CollectionSource = {
    list(request, signal) {
      if (late || !isLate(request)) return base.list(request, signal);
      heldSignal = signal;
      started.release();
      late = gate.promise.then(() => base.list(request, new AbortController().signal));
      return late;
    },
  };
  return {
    source,
    started: started.promise,
    get signal() {
      return heldSignal;
    },
    async release() {
      gate.release();
      await late?.then(
        () => undefined,
        () => undefined,
      );
      // One more turn lets the view's own `then` handler run.
      await new Promise((resolve) => setTimeout(resolve, 0));
    },
  };
}

function Screen({ workspace, source }: { workspace: string; source: CollectionSource }) {
  return (
    <MemoryRouter>
      <p>Kurum: {workspace}</p>
      <CollectionView definition={sampleDefinition} source={source} workspace={workspace} />
    </MemoryRouter>
  );
}

describe('request order', () => {
  it('keeps the last search when the earlier "vida" response arrives late', async () => {
    mockServer.use(
      http.get(LIST, ({ request }) => {
        const filters = new URL(request.url).searchParams.get('filters') ?? '';
        if (filters.includes('paslanmaz vida')) return rows('paslanmaz vida sonucu');
        if (filters.includes('vida')) return rows('eski vida sonucu');
        return rows('ilk liste');
      }),
    );
    const held = holdFirst((request) => {
      const text = JSON.stringify(request);
      return text.includes('vida') && !text.includes('paslanmaz');
    });
    render(<Screen workspace="kurum-a" source={held.source} />);
    await screen.findByText('ilk liste');
    const input = screen.getByRole('textbox', { name: 'Kayıt ara' });
    fireEvent.change(input, { target: { value: 'vida' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ara' }));
    await act(async () => {
      await held.started;
    });
    fireEvent.change(input, { target: { value: 'paslanmaz vida' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ara' }));
    await screen.findByText('paslanmaz vida sonucu');
    // The view cancelled the old request before its answer arrived.
    expect(held.signal?.aborted).toBe(true);
    await act(async () => {
      await held.release();
    });
    expect(screen.queryByText('eski vida sonucu')).not.toBeInTheDocument();
    expect(screen.getByText('paslanmaz vida sonucu')).toBeVisible();
    expect(input).toHaveValue('paslanmaz vida');
  });

  it('does not write organisation A late data on the organisation B screen', async () => {
    let calls = 0;
    mockServer.use(
      http.get(LIST, () => {
        calls += 1;
        // Organisation B reads first. The held organisation A request reads last.
        return rows(calls === 1 ? 'Kurum B kaydı' : 'Kurum A kaydı');
      }),
    );
    let first = true;
    const held = holdFirst(() => {
      const late = first;
      first = false;
      return late;
    });
    const { rerender } = render(<Screen workspace="kurum-a" source={held.source} />);
    await act(async () => {
      await held.started;
    });
    rerender(<Screen workspace="kurum-b" source={held.source} />);
    await screen.findByText('Kurum B kaydı');
    // The view cancelled the old request before its answer arrived.
    expect(held.signal?.aborted).toBe(true);
    await act(async () => {
      await held.release();
    });
    expect(calls).toBe(2);
    expect(screen.queryByText('Kurum A kaydı')).not.toBeInTheDocument();
    expect(screen.getByText('Kurum B kaydı')).toBeVisible();
    expect(screen.getByText('Kurum: kurum-b')).toBeVisible();
  });

  it('does not show the late error of organisation A on the organisation B screen', async () => {
    let calls = 0;
    mockServer.use(
      http.get(LIST, () => {
        calls += 1;
        // Organisation B reads first. The held organisation A request fails last.
        if (calls === 1) return rows('Kurum B kaydı');
        return HttpResponse.json({ errors: [{ type: 'ServerError' }] }, { status: 500 });
      }),
    );
    let first = true;
    const held = holdFirst(() => {
      const late = first;
      first = false;
      return late;
    });
    const { rerender } = render(<Screen workspace="kurum-a" source={held.source} />);
    await act(async () => {
      await held.started;
    });
    rerender(<Screen workspace="kurum-b" source={held.source} />);
    await screen.findByText('Kurum B kaydı');
    // The view cancelled the old request before its answer arrived.
    expect(held.signal?.aborted).toBe(true);
    await act(async () => {
      await held.release();
    });
    expect(calls).toBe(2);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText('Kurum B kaydı')).toBeVisible();
  });
});
