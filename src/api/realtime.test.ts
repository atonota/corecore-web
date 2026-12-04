import { describe, expect, it, vi } from 'vitest';

import { createRealtime, realtimeOptions, type RealtimeSocket } from './realtime';

/** A fake socket.io client. It records emitted events and lets the test deliver server events. */
function fakeSocket() {
  const listeners = new Map<string, Set<(payload: unknown) => void>>();
  const emitted: unknown[][] = [];
  const socket: RealtimeSocket = {
    emit: (event, ...args) => {
      emitted.push([event, ...args]);
    },
    on: (event, listener) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)?.add(listener);
    },
    off: (event, listener) => {
      listeners.get(event)?.delete(listener);
    },
  };
  const deliver = (event: string, payload: unknown) => {
    for (const listener of listeners.get(event) ?? []) listener(payload);
  };
  const count = (event: string) => listeners.get(event)?.size ?? 0;
  return { socket, emitted, deliver, count };
}

describe('canlı olaylar (socket.io, G-68)', () => {
  it('bağlantı adresi site ad alanını ve çerezi kullanır', () => {
    expect(realtimeOptions('https://kiraci.example.test', 'kiraci.example.test')).toEqual({
      url: 'https://kiraci.example.test/kiraci.example.test',
      path: '/socket.io',
      withCredentials: true,
    });
  });

  it('kayıt aboneliği doc_subscribe yollar ve yalnız o kaydın doc_update olayını iletir', () => {
    const { socket, emitted, deliver, count } = fakeSocket();
    const realtime = createRealtime(socket);
    const onUpdate = vi.fn();

    const stop = realtime.subscribeDoc('ToDo', 'TD-1', onUpdate);
    deliver('doc_update', { doctype: 'ToDo', name: 'TD-2', modified: 'x' });
    deliver('doc_update', { doctype: 'ToDo', name: 'TD-1', modified: '2026-12-03 10:00:00' });
    deliver('doc_update', 'bozuk');

    expect(emitted).toEqual([['doc_subscribe', 'ToDo', 'TD-1']]);
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(onUpdate).toHaveBeenCalledWith({
      doctype: 'ToDo',
      name: 'TD-1',
      modified: '2026-12-03 10:00:00',
    });

    stop();
    expect(emitted.at(-1)).toEqual(['doc_unsubscribe', 'ToDo', 'TD-1']);
    expect(count('doc_update')).toBe(0);
  });

  it('liste aboneliği doctype_subscribe yollar ve list_update olayını süzer', () => {
    const { socket, emitted, deliver } = fakeSocket();
    const realtime = createRealtime(socket);
    const onUpdate = vi.fn();

    const stop = realtime.subscribeList('ToDo', onUpdate);
    deliver('list_update', { doctype: 'Note', name: 'N-1' });
    deliver('list_update', { doctype: 'ToDo', name: 'TD-9' });

    expect(emitted).toEqual([['doctype_subscribe', 'ToDo']]);
    expect(onUpdate).toHaveBeenCalledWith({ doctype: 'ToDo', name: 'TD-9' });
    expect(onUpdate).toHaveBeenCalledTimes(1);

    stop();
    expect(emitted.at(-1)).toEqual(['doctype_unsubscribe', 'ToDo']);
  });

  it('Press Agent Job olayını (agent_job_update) dinler ve dinlemeyi bırakır', () => {
    const { socket, deliver, count } = fakeSocket();
    const realtime = createRealtime(socket);
    const onJob = vi.fn();

    const stop = realtime.onAgentJob(onJob);
    deliver('agent_job_update', { id: 'AJ-1', name: 'New Site', status: 'Running' });
    deliver('agent_job_update', { name: 'New Site', status: 'Running' });

    expect(onJob).toHaveBeenCalledTimes(1);
    expect(onJob).toHaveBeenCalledWith({ id: 'AJ-1', name: 'New Site', status: 'Running' });
    stop();
    expect(count('agent_job_update')).toBe(0);
  });
});
