import { useCallback, useLayoutEffect, useMemo, useRef } from 'react';

import { normalizeDynamicLinkTarget } from './dynamicLink';
import {
  buildFetchPlan,
  copiedChanges,
  linkedDoctype,
  linkedRecordKey,
  loadFetchedValues,
} from './fetchFrom';
import type { DocField, RecordDataAdapter } from './types';

/**
 * Receives the values that the answer of one link field changes: the new values of its copy
 * targets, and the fields that these values empty.
 */
export type FetchedValuesListener = (
  linkFieldName: string,
  changes: Readonly<Record<string, unknown>>,
) => void;

export interface UseFetchFromParams {
  adapter: Pick<RecordDataAdapter, 'getRecord'>;
  fields: readonly DocField[];
  /** Returns the record with the draft, as it is when an answer arrives. */
  readDoc: () => Readonly<Record<string, unknown>>;
  /** True when the form itself copied the value that the draft has for this field. */
  isOwnCopy?: ((fieldName: string) => boolean) | undefined;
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

/**
 * Copies values from a linked record when its link field changes (`fetch_from`).
 *
 * Each link field has at most one running read. A new read of the same link field stops the
 * older one, so a late answer cannot overwrite the newer values. When a read fails, the form
 * keeps the values it has. The server copies the values again when the record is saved.
 *
 * A copied value can change another link field, or the document type of a dynamic link. The
 * hook starts no read for the changed field. It stops the read that still runs for it, and it
 * reports the dynamic link and the values of that link as emptied (`copiedChanges`).
 *
 * An answer is dropped when the link field no longer points to the record that was read. The
 * record under the draft can change while a read runs, for example after a save conflict.
 *
 * The listener and the stopping of reads change inside the commit (layout effects). An answer
 * that arrives right after a commit meets the new listener, and a stopped read stays silent.
 */
export function useFetchFrom({
  adapter,
  fields,
  readDoc,
  isOwnCopy,
  onFetched,
}: UseFetchFromParams): FetchFromControls {
  const plan = useMemo(() => buildFetchPlan(fields), [fields]);
  const runningReads = useRef(new Map<string, AbortController>());
  const listener = useRef(onFetched);
  const docReader = useRef(readDoc);
  const ownCopyCheck = useRef(isOwnCopy);

  useLayoutEffect(() => {
    listener.current = onFetched;
    docReader.current = readDoc;
    ownCopyCheck.current = isOwnCopy;
  }, [isOwnCopy, onFetched, readDoc]);

  const cancelFetches = useCallback(() => {
    for (const controller of runningReads.current.values()) {
      controller.abort();
    }
    runningReads.current.clear();
  }, []);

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
      const requestedRecord = linkedRecordKey(linkField, doc);

      loadFetchedValues(adapter, {
        doctype: linkedDoctype(linkField, doc),
        name: normalizeDynamicLinkTarget(doc[linkFieldName]),
        rules,
        signal: controller.signal,
      }).then(
        (fetched) => {
          if (!isCurrentRead()) {
            return;
          }
          runningReads.current.delete(linkFieldName);
          const formDoc = docReader.current();
          if (linkedRecordKey(linkField, formDoc) !== requestedRecord) {
            return;
          }
          const changes = copiedChanges(
            fields,
            plan,
            formDoc,
            fetched,
            linkFieldName,
            ownCopyCheck.current,
          );
          for (const staleLink of changes.staleLinks) {
            runningReads.current.get(staleLink)?.abort();
            runningReads.current.delete(staleLink);
          }
          listener.current(linkFieldName, changes.values);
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

  // A read that started under older fields or another adapter must not supply values. The
  // same cleanup stops the reads when the form goes away. The fields also change when only
  // their language changes. The form still waits for the values then, so the read starts again.
  const stoppedReads = useRef<{ adapter: typeof adapter; linkFieldNames: string[] } | null>(null);
  useLayoutEffect(() => {
    const stopped = stoppedReads.current;
    stoppedReads.current = null;
    if (stopped?.adapter === adapter) {
      for (const linkFieldName of stopped.linkFieldNames) {
        requestFetch(linkFieldName, docReader.current());
      }
    }
    const reads = runningReads.current;
    return () => {
      stoppedReads.current = { adapter, linkFieldNames: [...reads.keys()] };
      cancelFetches();
    };
  }, [adapter, cancelFetches, requestFetch]);

  return { requestFetch, cancelFetches };
}
