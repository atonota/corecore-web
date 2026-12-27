// CW-P41: the support session the share depends on.
//
// Sharing starts only while the session is approved. It stops at once when the session ends.
// The support approval band drives this store: `request` when support asks, `approve` when the
// user agrees, `end` when either side finishes.

export type SupportSessionStatus = 'idle' | 'pending' | 'approved' | 'ended';

export interface SupportSession {
  status(): SupportSessionStatus;
  subscribe(listener: () => void): () => void;
  /** Support asks to see the screen. The user has not agreed yet. */
  request(): void;
  /** The user agrees. Only a pending request can be approved. */
  approve(): void;
  /** The user declines or ends the session. */
  end(): void;
}

export function createSupportSession(): SupportSession {
  let status: SupportSessionStatus = 'idle';
  const listeners = new Set<() => void>();
  const set = (next: SupportSessionStatus) => {
    if (status === next) return;
    status = next;
    for (const listener of [...listeners]) listener();
  };
  return {
    status: () => status,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    request() {
      if (status !== 'approved') set('pending');
    },
    approve() {
      if (status === 'pending') set('approved');
    },
    end() {
      if (status !== 'idle') set('ended');
    },
  };
}
