import { useCallback, useLayoutEffect, useMemo, useRef } from 'react';

import { normalizeDynamicLinkTarget } from './dynamicLink';
import { buildFetchPlan, loadFetchedValues } from './fetchFrom';
import type { DocField, RecordDataAdapter } from './types';

/** Receives the new values of the copy targets of one link field. */
export type FetchedValuesListener = (
  linkFieldName: string,
  fetched: Readonly<Record<string, unknown>>,
) => void;

export interface UseFetchFromParams {
  adapter: Pick<RecordDataAdapter, 'getRecord'>;
  fields: readonly DocField[];
  onFetched: FetchedValuesListener;
}

export interface FetchFromControls {
  /**
   * Call it after a link field changed. `doc` is the record with the new link value.
   * A link field without a copy rule starts no read.
   */
  requestFetch: (linkFieldName: string, doc: Readonly<Record<string, unknown>>) => void;
  /** Stops every running read. A stopped read does not call `onFetched`. */
  cancelFetches: () => void;
}

/** The document type that a link field points to. A dynamic link reads it from another field. */
function linkedDoctype(field: DocField, doc: Readonly<Record<string, unknown>>): string {
  const options = normalizeDynamicLinkTarget(field.options);
  return field.fieldtype === 'Dynamic Link' ? normalizeDynamicLinkTarget(doc[options]) : options;
}

/**
 * Copies values from a linked record when its link field changes (`fetch_from`).
 *
 * Each link field has at most one running read. A new read of the same link field stops the
 * older one, so a late answer cannot overwrite the newer values. When a read fails, the form
 * keeps the values it has. The server copies the values again when the record is saved.
 *
 * The listener and the stopping of reads change inside the commit (layout effects). An answer
 * that arrives right after a commit meets the new listener, and a stopped read stays silent.
 */
export function useFetchFrom({
  adapter,
  fields,
  onFetched,
}: UseFetchFromParams): FetchFromControls {
  const plan = useMemo(() => buildFetchPlan(fields), [fields]);
  const runningReads = useRef(new Map<string, AbortController>());
  const listener = useRef(onFetched);

  useLayoutEffect(() => {
    listener.current = onFetched;
  }, [onFetched]);

  const cancelFetches = useCallback(() => {
    for (const controller of runningReads.current.values()) {
      controller.abort();
    }
    runningReads.current.clear();
  }, []);

  // A read that started under older fields or another adapter must not supply values. The
  // same cleanup stops the reads when the form goes away.
  useLayoutEffect(() => cancelFetches, [adapter, cancelFetches, fields]);

  const requestFetch = useCallback(
    (linkFieldName: string, doc: Readonly<Record<string, unknown>>) => {
      const rules = plan.get(linkFieldName);
      const linkField = fields.find((field) => field.fieldname === linkFieldName);
      if (!rules || !linkField) {
        return;
      }
      runningReads.current.get(linkFieldName)?.abort();
      const controller = new AbortController();
      runningReads.current.set(linkFieldName, controller);
      const isCurrentRead = () => runningReads.current.get(linkFieldName) === controller;

      loadFetchedValues(adapter, {
        doctype: linkedDoctype(linkField, doc),
        name: normalizeDynamicLinkTarget(doc[linkFieldName]),
        rules,
        signal: controller.signal,
      }).then(
        (fetched) => {
          if (isCurrentRead()) {
            runningReads.current.delete(linkFieldName);
            listener.current(linkFieldName, fetched);
          }
        },
        () => {
          if (isCurrentRead()) {
            runningReads.current.delete(linkFieldName);
          }
        },
      );
    },
    [adapter, fields, plan],
  );

  return { requestFetch, cancelFetches };
}
