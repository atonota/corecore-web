// Frappe realtime events over socket.io (G-68).
//
// Frappe 16 `realtime/handlers.js` joins rooms on `doc_subscribe`, `doctype_subscribe` and their
// `*_unsubscribe` pairs. The server sends `doc_update` and `list_update`. Press sends
// `agent_job_update` (`press/press/doctype/agent_job/agent_job.py` `publish_update`).
//
// The socket.io client library is not bundled here. The caller passes a socket with the small
// interface below. This keeps socket.io out of the first-load bundle. The session cookie
// authenticates the socket; no token is sent.

/** The part of a socket.io client socket this module uses. */
export interface RealtimeSocket {
  emit(event: string, ...args: unknown[]): void;
  on(event: string, listener: (payload: unknown) => void): void;
  off(event: string, listener: (payload: unknown) => void): void;
}

/** Connection options for `io(url, { path, withCredentials })`. The namespace is the site name. */
export interface RealtimeOptions {
  url: string;
  path: '/socket.io';
  withCredentials: true;
}

export function realtimeOptions(siteUrl: string, siteName: string): RealtimeOptions {
  const origin = new URL(siteUrl).origin;
  return {
    url: `${origin}/${encodeURIComponent(siteName)}`,
    path: '/socket.io',
    withCredentials: true,
  };
}

export interface DocUpdate {
  doctype: string;
  name: string;
  [key: string]: unknown;
}

export interface AgentJobUpdate {
  /** Agent Job record name. */
  id: string;
  status: string;
  [key: string]: unknown;
}

type Stop = () => void;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isDocUpdate(value: unknown): value is DocUpdate {
  return isRecord(value) && typeof value.doctype === 'string' && typeof value.name === 'string';
}

function isAgentJobUpdate(value: unknown): value is AgentJobUpdate {
  return isRecord(value) && typeof value.id === 'string' && typeof value.status === 'string';
}

export function createRealtime(socket: RealtimeSocket) {
  function listen(event: string, listener: (payload: unknown) => void): Stop {
    socket.on(event, listener);
    return () => socket.off(event, listener);
  }

  return {
    /** Calls `onUpdate` when this record changes. The return value stops the subscription. */
    subscribeDoc(doctype: string, name: string, onUpdate: (update: DocUpdate) => void): Stop {
      socket.emit('doc_subscribe', doctype, name);
      const stop = listen('doc_update', (payload) => {
        if (isDocUpdate(payload) && payload.doctype === doctype && payload.name === name) {
          onUpdate(payload);
        }
      });
      return () => {
        stop();
        socket.emit('doc_unsubscribe', doctype, name);
      };
    },

    /** Calls `onUpdate` when a record of this DocType is added, changed or deleted. */
    subscribeList(doctype: string, onUpdate: (update: DocUpdate) => void): Stop {
      socket.emit('doctype_subscribe', doctype);
      const stop = listen('list_update', (payload) => {
        if (isDocUpdate(payload) && payload.doctype === doctype) onUpdate(payload);
      });
      return () => {
        stop();
        socket.emit('doctype_unsubscribe', doctype);
      };
    },

    /** Press Agent Job progress. The server sends it to the user's own room; no subscribe is needed. */
    onAgentJob(onUpdate: (update: AgentJobUpdate) => void): Stop {
      return listen('agent_job_update', (payload) => {
        if (isAgentJobUpdate(payload)) onUpdate(payload);
      });
    },
  };
}

export type Realtime = ReturnType<typeof createRealtime>;
