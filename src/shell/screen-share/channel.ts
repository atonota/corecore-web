// CW-P41: the small share channel interface.
//
// The production channel is a Hocuspocus server. The DevOps owner sets it up; today it does not
// exist. The panel therefore writes only through this interface. Tests and the e2e build use the
// memory channel below. No pixels or video are sent: only the structured, masked state.

import type { SharedScalar } from './mask';

/** One masked row of the visible list page. Masked fields are absent from `values`. */
export interface SharedRow {
  /** `null` if the record name itself is masked. */
  name: string | null;
  values: Record<string, SharedScalar>;
}

/** List screen state. Only the visible page is described. */
export interface SharedListState {
  route: string;
  doctype: string;
  view: string;
  /** Active filter. If the filter field is masked, the value is `null`. Search text is never sent. */
  filter: { field: string; value: string | null } | null;
  /** `field` is `null` if the sort field is masked: the order would reveal the hidden values. */
  sort: { field: string | null; direction: 'asc' | 'desc' };
  page: number;
  size: number;
  /** Names of the selected visible rows. */
  selection: string[];
  rows: SharedRow[];
  /** Names of the masked columns. Their values are not sent. */
  masked: string[];
}

/** Record form state. `draft` holds only unmasked fields. */
export interface SharedRecordState {
  /** If the record name is masked, the route ends with the `:name` placeholder. */
  route: string;
  doctype: string;
  /** `null` if the record name is masked. */
  name: string | null;
  draft: Record<string, SharedScalar>;
  masked: string[];
}

/** One write to the channel. */
export interface SharedScreenState {
  /** Increases by one per write within a share session. */
  seq: number;
  /** Only a route a view gives. `null` on a page that gives none: the raw address is never sent. */
  route: string | null;
  scroll: { top: number; left: number };
  list?: SharedListState;
  record?: SharedRecordState;
}

/**
 * Operator presence sent by the support operator. `x` and `y` are fractions (0 to 1) of the
 * customer's viewport. `highlight` is a field name or a row name on the customer's screen.
 */
export interface OperatorPresence {
  x: number;
  y: number;
  highlight?: string | undefined;
}

export interface ScreenShareChannel {
  write(state: SharedScreenState): void;
  /** Listens to operator presence. `null` means the operator's pointer left. */
  onOperator(listener: (presence: OperatorPresence | null) => void): () => void;
  close(): void;
}

/** Memory channel for tests and the e2e build. It keeps every write in `records`. */
export interface MemoryShareChannel extends ScreenShareChannel {
  readonly records: SharedScreenState[];
  readonly closed: boolean;
  sendOperator(presence: OperatorPresence | null): void;
}

export function createMemoryShareChannel(): MemoryShareChannel {
  const records: SharedScreenState[] = [];
  const listeners = new Set<(presence: OperatorPresence | null) => void>();
  let closed = false;
  return {
    records,
    get closed() {
      return closed;
    },
    write(state) {
      // A closed channel accepts no writes. This is a second guard after the provider's own.
      if (closed) return;
      records.push(structuredClone(state));
    },
    onOperator(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    sendOperator(presence) {
      if (closed) return;
      for (const listener of listeners) listener(presence);
    },
    close() {
      closed = true;
      for (const listener of listeners) listener(null);
      listeners.clear();
    },
  };
}
