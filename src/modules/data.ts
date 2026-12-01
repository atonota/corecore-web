import { useCallback, useEffect, useRef, useState } from 'react';
import type { ApiErrorKind } from '../api';
export type FailureKind =
  | 'forbidden'
  | 'expired'
  | 'invalid'
  | 'failure'
  | 'uncertain'
  | 'notFound'
  | 'conflict'
  | 'rateLimited'
  | 'requestRejected'
  | 'csrf';
const failures: Record<ApiErrorKind, FailureKind> = {
  session_expired: 'expired',
  forbidden: 'forbidden',
  not_found: 'notFound',
  conflict: 'conflict',
  rate_limited: 'rateLimited',
  invalid_request: 'requestRejected',
  csrf: 'csrf',
  network: 'failure',
  timeout: 'failure',
  unavailable: 'failure',
  unknown: 'failure',
  invalid_response: 'invalid',
};
export function failureKind(error: unknown, writing = false): FailureKind {
  const kind =
    typeof error === 'object' && error !== null && 'kind' in error ? error.kind : undefined;
  const failure =
    typeof kind === 'string' && Object.prototype.hasOwnProperty.call(failures, kind)
      ? failures[kind as ApiErrorKind]
      : error instanceof Error && error.message === 'invalid_response'
        ? 'invalid'
        : 'failure';
  return writing && (failure === 'failure' || failure === 'invalid') ? 'uncertain' : failure;
}
/** The server's error type of a shared API error. Other errors have none. */
function errorCode(error: unknown): { code?: string } {
  const code =
    typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
  return typeof code === 'string' && code ? { code } : {};
}
export type Resource<T> =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'error'; error: FailureKind }
  | { status: 'ready'; data: T };
export function useRead<T>(load: ((signal: AbortSignal) => Promise<T>) | null, key: string) {
  const [revision, setRevision] = useState(0);
  const requestKey = `${key}:${revision}`;
  const [result, setResult] = useState<{ key: string; state: Resource<T> }>();
  useEffect(() => {
    if (!load) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const data = await load(controller.signal);
        if (!controller.signal.aborted)
          setResult({ key: requestKey, state: { status: 'ready', data } });
      } catch (error) {
        if (!controller.signal.aborted)
          setResult({ key: requestKey, state: { status: 'error', error: failureKind(error) } });
      }
    })();
    return () => controller.abort();
  }, [load, requestKey]);
  const state: Resource<T> = !load
    ? { status: 'unavailable' }
    : result?.key === requestKey
      ? result.state
      : { status: 'loading' };
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  return { state, refresh };
}
export function useMutation() {
  const request = useRef<AbortController | null>(null);
  const [state, setState] = useState<
    | { status: 'idle' | 'pending' | 'success' }
    // `code` is the server's error type, for example `DuplicateEntryError`. A page may name it.
    | { status: 'error'; error: FailureKind; code?: string }
  >({ status: 'idle' });
  useEffect(() => () => request.current?.abort(), []);
  async function run<T>(action: (signal: AbortSignal) => Promise<T>): Promise<T | undefined> {
    if (request.current) return undefined;
    const controller = new AbortController();
    request.current = controller;
    setState({ status: 'pending' });
    try {
      const result = await action(controller.signal);
      if (controller.signal.aborted) return undefined;
      setState({ status: 'success' });
      return result;
    } catch (error) {
      if (!controller.signal.aborted)
        setState({ status: 'error', error: failureKind(error, true), ...errorCode(error) });
      return undefined;
    }
    // One write per review. A fresh read/remount is required after any outcome.
  }
  return { state, run };
}
