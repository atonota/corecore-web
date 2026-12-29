import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { focusIsLost } from '@/components/dialog/focus-return';
import { isMaskedField, maskValues } from '@/shell/screen-share/mask';
import { RecordApiError } from './adapter';
import { evaluateFieldState } from './conditions';
import { dynamicLinkDependents, normalizeDynamicLinkTarget } from './dynamicLink';
import {
  draftWithoutStaleCopies,
  emptiedGuardedCopies,
  linkedRecordKey,
  type CopySource,
} from './fetchFrom';
import { buildFormLayout, isLayoutBreakFieldType } from './layout';
import { formatRecordMessage } from './messages';
import { applyNewRecordContext } from './prefill';
import { SchemaValidationError, validateRecordAgainstMeta } from './schema';
import { mapServerFieldErrors } from './serverFieldErrors';
import type {
  DocField,
  DocTypeMeta,
  NewRecordContext,
  RecordConflictInfo,
  RecordDocument,
  RecordErrorCode,
  RecordLocale,
  RecordScreenState,
} from './types';
import { useFetchFrom } from './useFetchFrom';
import { computeDirtyFields, describeLostText, validateRecordDraft } from './validation';
import type {
  RecordViewBodyProps,
  LifecycleKind,
  ResultKind,
  RecordShareState,
} from './RecordView';

// One list for every render without a loaded form. A new list in each render would stop
// the reads of `useFetchFrom` in each render.
const NO_FIELDS: readonly DocField[] = [];

function buildInitialNewRecord(meta: DocTypeMeta): RecordDocument {
  const initial: RecordDocument = { name: '' };
  for (const field of meta.schema.fields) {
    if (isLayoutBreakFieldType(field.fieldtype)) {
      continue;
    }
    if (field.default !== undefined && field.default !== null) {
      initial[field.fieldname] = field.default;
    } else if (field.fieldtype === 'Table' || field.fieldtype === 'Table MultiSelect') {
      initial[field.fieldname] = [];
    } else if (field.fieldtype === 'Check') {
      initial[field.fieldname] = 0;
    }
  }
  return initial;
}

/** Failed action, in the language of the moment it failed. */
interface ActionError {
  message: string;
  code: RecordErrorCode;
  locale: RecordLocale;
}

export function useRecordDraft(props: RecordViewBodyProps) {
  const {
    doctype,
    locale = 'tr',
    name,
    createMode = false,
    adapter,
    onSaved,
    onScreenState,
    isPhoneViewport,
    arrivalRef,
  } = props;

  const [screenState, setScreenState] = useState<RecordScreenState>(() =>
    !name && !createMode ? { status: 'empty', reason: 'no_record' } : { status: 'loading' },
  );
  const [reloadNonce, setReloadNonce] = useState(0);

  // RE-5: Server record stays in screenState; only user draft overrides live in draftEdits.
  // Review 3 Blocker 1: Keying RecordViewBody by record identity resets local state on navigation
  // without calling setState synchronously inside useEffect.
  const [draftEdits, setDraftEdits] = useState<Record<string, unknown>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [validationAttempt, setValidationAttempt] = useState({ fieldname: '', sequence: 0 });
  const [actionError, setActionError] = useState<ActionError | null>(null);
  const [conflict, setConflict] = useState<RecordConflictInfo | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const errorBannerRef = useRef<HTMLDivElement>(null);
  const conflictBannerRef = useRef<HTMLDivElement>(null);
  // The user may be far down the form. The header is sticky and its height depends on the text, so
  // the banner stops below it. This runs before the next effect: a wrong field still wins the view.
  const showBanner = (banner: HTMLElement | null) => {
    if (!banner) return;
    banner.style.scrollMarginBlockStart = `${headerRef.current?.offsetHeight ?? 0}px`;
    banner.scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
  };
  useEffect(() => {
    if (actionError) showBanner(errorBannerRef.current);
  }, [actionError]);
  useEffect(() => {
    if (conflict) showBanner(conflictBannerRef.current);
  }, [conflict]);
  useEffect(() => {
    const form = formRef.current;
    if (!form || !validationAttempt.fieldname) return;
    // Ant Design mounts and reveals tab panels after the parent's commit. Wait for that
    // DOM change, then disconnect. No timer or animation duration controls focus.
    const focusInvalidField = () => {
      const field = Array.from(
        form.querySelectorAll<HTMLElement>('.rv-field[data-fieldname]'),
      ).find((element) => element.dataset['fieldname'] === validationAttempt.fieldname);
      const control = field?.querySelector<HTMLElement>(
        'input[aria-invalid="true"], textarea[aria-invalid="true"], button[aria-invalid="true"], [aria-invalid="true"][tabindex]:not([tabindex="-1"])',
      );
      if (!control || control.closest('[hidden], [aria-hidden="true"], .ant-tabs-tabpane-hidden'))
        return false;
      control.focus();
      if (document.activeElement !== control) return false;
      field?.scrollIntoView?.({ block: 'center', behavior: 'instant' });
      return true;
    };
    if (focusInvalidField()) return;
    const observer = new MutationObserver(() => {
      if (focusInvalidField()) observer.disconnect();
    });
    observer.observe(form, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'style', 'hidden', 'aria-hidden', 'aria-invalid'],
    });
    return () => observer.disconnect();
  }, [validationAttempt]);
  // Set by a save that unclear text in a hidden or locked field stopped. Only then its message shows.
  const [lostTextStop, setLostTextStop] = useState<{ focus: boolean } | null>(null);
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});
  const [activeTabKey, setActiveTabKey] = useState<string | undefined>(undefined);
  const [isSaving, setIsSaving] = useState(false);
  const [runningAction, setRunningAction] = useState<LifecycleKind | null>(null);
  const [actionResult, setActionResult] = useState<ResultKind | null>(null);

  const requestSeqRef = useRef(0);
  const savingLockRef = useRef(false);
  const contextRef = useRef<NewRecordContext | undefined>(undefined);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const refreshBannerRef = useRef<HTMLDivElement>(null);
  // Name of the record on screen. A new form gets it with its first save, so a later read finds it.
  const recordNameRef = useRef(createMode ? undefined : name);
  // Running file uploads. Save and Submit wait for them, or the file would be missing.
  const [uploads, setUploads] = useState(0);
  const trackUpload = useCallback(() => {
    setUploads((n) => n + 1);
    return () => setUploads((n) => n - 1);
  }, []);
  const [uploadRound, setUploadRound] = useState(0);
  const uploadWait = useMemo(
    () => ({ track: trackUpload, round: uploadRound }),
    [trackUpload, uploadRound],
  );
  // The pressed button leaves the page after a finished action. The title takes the lost focus.
  const [titleFocusRequest, setTitleFocusRequest] = useState(0);
  useEffect(() => {
    if (titleFocusRequest === 0) return;
    // After a save without further edits the Save button stays, but it is disabled.
    // Safari gives a pressed button no focus: it goes to the page part around the form.
    const active = document.activeElement;
    if (focusIsLost() || active?.matches(':disabled') || active?.contains(titleRef.current))
      titleRef.current?.focus();
  }, [titleFocusRequest]);
  useEffect(() => {
    const arrival = arrivalRef.current;
    if (screenState.status !== 'ready' || !arrival || arrival.name !== recordNameRef.current)
      return;
    arrivalRef.current = null;
    // The live region is on the page now, so a text that is added here is read out.
    if (arrival.result) setActionResult(arrival.result);
    setTitleFocusRequest((n) => n + 1);
  }, [arrivalRef, screenState.status]);
  // Failed reads of the form definition in the new language, and whether the user is trying again.
  const [metaRefresh, setMetaRefresh] = useState({ failures: 0, retrying: false });

  const isReadyRef = useRef(false);
  useLayoutEffect(() => {
    isReadyRef.current = screenState.status === 'ready';
  }, [screenState.status]);

  useEffect(() => {
    if (!name && !createMode) {
      return undefined;
    }

    const controller = new AbortController();
    requestSeqRef.current += 1;
    const currentSeq = requestSeqRef.current;

    // The form is open and the language changed. Only the form definition is read again. The record
    // stays: a newer version under the draft would switch off the conflict warning of the save.
    const refreshMeta = async () => {
      try {
        const meta = await adapter.getDocTypeMeta({
          doctype,
          language: locale,
          signal: controller.signal,
        });
        if (controller.signal.aborted || currentSeq !== requestSeqRef.current) return;
        if (meta.truncated) throw new Error('truncated_meta');
        // The retry button goes away. The focus must not fall to the page.
        if (refreshBannerRef.current?.contains(document.activeElement)) titleRef.current?.focus();
        const next = applyNewRecordContext(meta, { name: '' }, contextRef.current).meta;
        setScreenState((prev) => (prev.status === 'ready' ? { ...prev, meta: next } : prev));
        setMetaRefresh({ failures: 0, retrying: false });
      } catch {
        if (controller.signal.aborted || currentSeq !== requestSeqRef.current) return;
        setMetaRefresh((prev) => ({ failures: prev.failures + 1, retrying: false }));
      }
    };

    const load = async () => {
      // A form that opens again after an error screen starts without the old draft.
      const showForm = (next: Extract<RecordScreenState, { status: 'ready' }>) => {
        setDraftEdits({});
        setFieldErrors({});
        setActionError(null);
        setConflict(null);
        setMetaRefresh({ failures: 0, retrying: false });
        setScreenState(next);
      };
      try {
        const metaPromise = adapter.getDocTypeMeta({
          doctype,
          language: locale,
          signal: controller.signal,
        });

        const recordName = recordNameRef.current;
        if (!recordName) {
          const loadContext = async () => {
            try {
              return await adapter.getNewRecordContext?.({ doctype, signal: controller.signal });
            } catch (err) {
              // Context is optional. Invalid responses and expired sessions keep their error flow.
              if (
                err instanceof RecordApiError &&
                err.code !== 'invalid_response' &&
                err.code !== 'session_expired'
              ) {
                return undefined;
              }
              throw err;
            }
          };
          const [meta, context] = await Promise.all([metaPromise, loadContext()]);
          if (controller.signal.aborted || currentSeq !== requestSeqRef.current) {
            return;
          }
          if (meta.truncated) {
            setScreenState({
              status: 'error',
              code: 'truncated_meta',
              message: formatRecordMessage(locale, 'errorTruncatedMeta'),
            });
            return;
          }
          contextRef.current = context;
          showForm({
            status: 'ready',
            ...applyNewRecordContext(meta, buildInitialNewRecord(meta), context),
          });
          return;
        }

        const [meta, record] = await Promise.all([
          metaPromise,
          adapter.getRecord({ doctype, name: recordName, signal: controller.signal }),
        ]);

        if (controller.signal.aborted || currentSeq !== requestSeqRef.current) {
          return;
        }

        if (meta.truncated) {
          setScreenState({
            status: 'error',
            code: 'truncated_meta',
            message: formatRecordMessage(locale, 'errorTruncatedMeta'),
          });
          return;
        }

        let validatedRecord: RecordDocument;
        try {
          validatedRecord = validateRecordAgainstMeta(record, meta);
        } catch (err) {
          if (err instanceof SchemaValidationError) {
            setScreenState({
              status: 'error',
              code: 'invalid_response',
              message: formatRecordMessage(locale, 'invalidServerResponse'),
            });
            return;
          }
          throw err;
        }

        showForm({
          status: 'ready',
          meta,
          record: validatedRecord,
        });
      } catch (err) {
        if (controller.signal.aborted || currentSeq !== requestSeqRef.current) {
          return;
        }
        if (err instanceof RecordApiError) {
          if (err.code === 'unauthorized') {
            setScreenState({ status: 'unauthorized', reason: 'permission_denied' });
            return;
          }
          if (err.code === 'session_expired') {
            setScreenState({ status: 'unauthorized', reason: 'session_expired' });
            return;
          }
          if (err.code === 'not_found') {
            setScreenState({ status: 'empty', reason: 'not_found' });
            return;
          }
          setScreenState({
            status: 'error',
            code: err.code,
            message: err.message,
          });
          return;
        }
        setScreenState({
          status: 'error',
          code: 'server_error',
          message: formatRecordMessage(locale, 'errorDefaultDescription'),
        });
      }
    };

    void (isReadyRef.current ? refreshMeta() : load());

    return () => {
      controller.abort();
    };
  }, [adapter, createMode, doctype, locale, name, reloadNonce]);

  const handleRefreshRetry = () => {
    setMetaRefresh((prev) => ({ ...prev, retrying: true }));
    setReloadNonce((n) => n + 1);
  };

  // G-69: The record with the draft, as the latest commit or the latest copy left it. Two
  // answers can arrive before the next render. The second one must see what the first wrote.
  const currentDoc = useRef<Readonly<Record<string, unknown>>>({});
  const readCurrentDoc = useCallback(() => currentDoc.current, []);
  // G-69: The draft alone, kept up to date in the same way. A field action waits for the server,
  // and an answer can write to the draft during that time.
  const currentDraft = useRef<Readonly<Record<string, unknown>>>({});

  const fetchFields = screenState.status === 'ready' ? screenState.meta.schema.fields : NO_FIELDS;
  // G-69: The record that each copied value of the draft came from. A value that the user
  // writes has no entry. An entry counts only while its value is in the draft.
  const copySources = useRef(new Map<string, CopySource>());
  const isOwnCopy = useCallback(
    (fieldName: string) =>
      copySources.current.has(fieldName) && Object.hasOwn(currentDraft.current, fieldName),
    [],
  );

  // G-69: The values that a link field copies from its linked record go into the draft. So do
  // the fields that these values empty, for example a dynamic link whose document type changed.
  const applyFetchedValues = useCallback(
    (linkFieldName: string, changes: Readonly<Record<string, unknown>>) => {
      const targets = Object.keys(changes);
      const linkField = fetchFields.find((field) => field.fieldname === linkFieldName);
      if (linkField) {
        const record = linkedRecordKey(linkField, currentDoc.current);
        for (const target of targets) {
          copySources.current.set(target, { linkFieldName, record });
        }
      }
      currentDoc.current = { ...currentDoc.current, ...changes };
      currentDraft.current = { ...currentDraft.current, ...changes };
      setDraftEdits((prev) => ({ ...prev, ...changes }));
      setFieldErrors((prev) =>
        targets.some((key) => Object.hasOwn(prev, key))
          ? Object.fromEntries(Object.entries(prev).filter(([key]) => !targets.includes(key)))
          : prev,
      );
    },
    [fetchFields],
  );
  const { requestFetch, cancelFetches } = useFetchFrom({
    adapter,
    fields: fetchFields,
    readDoc: readCurrentDoc,
    isOwnCopy,
    onFetched: applyFetchedValues,
  });

  // G-69: A newer record comes under the draft. A value copied from the older record must not
  // stay beside a link field that points to another record now. Its error goes with it. The
  // draft is read again inside the update: an answer may have written to it since the render.
  // A link field of the draft can point to a record that neither the older form nor the newer
  // record points to, for example its own name under the newer document type. The form reads
  // that record, as it does after every change of a link field.
  const keepDraftOver = useCallback(
    (newer: Readonly<Record<string, unknown>>, fields: readonly DocField[]) => {
      const sources = new Map(copySources.current);
      const kept = draftWithoutStaleCopies(fields, sources, newer, currentDraft.current);
      // The newer record can fill a guarded field that was empty in the form. When the draft has
      // another link, that value belongs to the link of the newer record and not to the draft.
      const olderDoc = currentDoc.current;
      const linksOfDraft = Object.fromEntries(
        fields
          .filter(
            (field) =>
              Object.hasOwn(kept.draft, field.fieldname) &&
              linkedRecordKey(field, { ...newer, ...kept.draft }) !== linkedRecordKey(field, newer),
          )
          .map((field) => [field.fieldname, kept.draft[field.fieldname]]),
      );
      const emptied = emptiedGuardedCopies(
        fields,
        newer,
        linksOfDraft,
        (fieldName) => !olderDoc[fieldName],
      );
      setDraftEdits((prev) => ({
        ...emptied,
        ...draftWithoutStaleCopies(fields, sources, newer, prev).draft,
      }));
      setFieldErrors((prev) =>
        kept.removed.some((key) => Object.hasOwn(prev, key))
          ? Object.fromEntries(Object.entries(prev).filter(([key]) => !kept.removed.includes(key)))
          : prev,
      );
      const nextDraft = { ...emptied, ...kept.draft };
      const nextDoc = { ...newer, ...nextDraft };
      const changedLinks = fields.filter((field) => {
        const pointsTo = linkedRecordKey(field, nextDoc);
        return (
          pointsTo !== linkedRecordKey(field, currentDoc.current) &&
          pointsTo !== linkedRecordKey(field, newer)
        );
      });
      // An empty link sends no request, so its answer can come before the next render. The
      // answer must be compared with this record already, not with the older one.
      currentDoc.current = nextDoc;
      currentDraft.current = nextDraft;
      for (const field of changedLinks) {
        requestFetch(field.fieldname, nextDoc);
      }
    },
    [requestFetch],
  );

  const handleRetry = useCallback(() => {
    setDraftEdits({});
    setFieldErrors({});
    setActionError(null);
    setConflict(null);
    setScreenState(
      !name && !createMode ? { status: 'empty', reason: 'no_record' } : { status: 'loading' },
    );
    setReloadNonce((n) => n + 1);
  }, [createMode, name]);

  const handleFieldChange = useCallback(
    (fieldname: string, nextValue: unknown) => {
      const baseVal = screenState.status === 'ready' ? screenState.record[fieldname] : undefined;
      const prevVal = Object.hasOwn(draftEdits, fieldname) ? draftEdits[fieldname] : baseVal;
      const targetChanged =
        screenState.status === 'ready' &&
        normalizeDynamicLinkTarget(prevVal) !== normalizeDynamicLinkTarget(nextValue);
      const reset = targetChanged
        ? dynamicLinkDependents(screenState.meta.schema.fields, fieldname)
        : [];
      const cleared = [fieldname, ...reset];
      const emptiedLinks = Object.fromEntries(reset.map((dep) => [dep, null]));
      const emptiedCopies = targetChanged
        ? emptiedGuardedCopies(
            screenState.meta.schema.fields,
            { ...screenState.record, ...draftEdits },
            { [fieldname]: nextValue, ...emptiedLinks },
            isOwnCopy,
          )
        : {};
      for (const writtenByUser of cleared) {
        copySources.current.delete(writtenByUser);
      }
      setDraftEdits((prev) => ({
        ...prev,
        [fieldname]: nextValue,
        ...emptiedLinks,
        ...emptiedCopies,
      }));
      if (targetChanged) {
        // G-69: The changed field and each link field that it emptied copy their values again.
        const nextDoc = {
          ...screenState.record,
          ...draftEdits,
          [fieldname]: nextValue,
          ...emptiedLinks,
          ...emptiedCopies,
        };
        // An emptied copy waits for the new record. Its source must say so, or the form would
        // take it for a copy of the older record when a newer record comes under the draft.
        for (const [target, source] of copySources.current) {
          const link = screenState.meta.schema.fields.find(
            (field) => field.fieldname === source.linkFieldName,
          );
          if (link && (nextDoc[target] ?? '') === '') {
            copySources.current.set(target, { ...source, record: linkedRecordKey(link, nextDoc) });
          }
        }
        for (const changedFieldName of cleared) {
          requestFetch(changedFieldName, nextDoc);
        }
      }
      const changedFields = [...cleared, ...Object.keys(emptiedCopies)];
      setFieldErrors((prev) =>
        changedFields.some((key) => Object.hasOwn(prev, key))
          ? Object.fromEntries(Object.entries(prev).filter(([key]) => !changedFields.includes(key)))
          : prev,
      );
    },
    [draftEdits, isOwnCopy, requestFetch, screenState],
  );

  const handleDiscard = useCallback(() => {
    cancelFetches();
    setUploadRound((n) => n + 1);
    setDraftEdits({});
    setFieldErrors({});
    setActionError(null);
    setConflict(null);
  }, [cancelFetches]);

  const readyMeta = screenState.status === 'ready' ? screenState.meta : undefined;
  const baseRecord = screenState.status === 'ready' ? screenState.record : undefined;

  const effectiveDoc = useMemo<Readonly<Record<string, unknown>>>(() => {
    if (!baseRecord) {
      return draftEdits;
    }
    return {
      ...baseRecord,
      ...draftEdits,
    };
  }, [baseRecord, draftEdits]);
  useLayoutEffect(() => {
    currentDoc.current = effectiveDoc;
    currentDraft.current = draftEdits;
  }, [draftEdits, effectiveDoc]);

  // CW-P41: the masked draft for a support share. Masking happens here, at the source.
  // Only fields on screen are shared. A hidden field or one whose condition is false is left out.
  const shareState = useMemo<RecordShareState | undefined>(() => {
    if (!onScreenState || !readyMeta) return undefined;
    const { schema } = readyMeta;
    const maskFields = schema.support_mask_fields ?? [];
    const shown = schema.fields.filter(
      (field) => evaluateFieldState(field, { doc: effectiveDoc }).visible,
    );
    const { values, masked } = maskValues(effectiveDoc, shown, maskFields);
    const nameMasked = isMaskedField(
      { fieldname: 'name', fieldtype: 'Data', sensitivity: schema.sensitivity },
      maskFields,
    );
    return { doctype, name: nameMasked ? null : (name ?? null), draft: values, masked };
  }, [onScreenState, readyMeta, effectiveDoc, doctype, name]);
  useEffect(() => {
    if (shareState) onScreenState?.(shareState);
  }, [shareState, onScreenState]);

  const dirtyFields = useMemo(() => {
    if (!readyMeta || !baseRecord) {
      return [];
    }
    return computeDirtyFields(readyMeta.schema.fields, baseRecord, effectiveDoc);
  }, [baseRecord, effectiveDoc, readyMeta]);

  // An error keeps the words of the moment it was found. The form's own errors are written again,
  // so they follow the language. An error of the server stays as the server wrote it.
  const shownErrors = useMemo(() => {
    if (!readyMeta || !baseRecord || Object.keys(fieldErrors).length === 0) return fieldErrors;
    const current = validateRecordDraft(readyMeta, effectiveDoc, locale, {
      isExistingRecord: baseRecord.name.length > 0,
      baseRecord,
    });
    return Object.fromEntries(
      Object.entries(fieldErrors).map(([key, text]) => [key, current[key] ?? text]),
    );
  }, [baseRecord, effectiveDoc, fieldErrors, locale, readyMeta]);

  const dirtySet = useMemo(() => new Set(dirtyFields), [dirtyFields]);
  const dirtyCount = dirtyFields.length;

  const layout = useMemo(() => {
    if (!readyMeta) {
      return { hasExplicitTabs: false, tabs: [] };
    }
    return buildFormLayout(readyMeta.schema.fields, {
      doc: effectiveDoc,
      isPhoneViewport,
      defaultTabLabel: formatRecordMessage(locale, 'defaultTabLabel'),
    });
  }, [effectiveDoc, isPhoneViewport, locale, readyMeta]);

  // Unclear number text in a field that is hidden or locked now. It stops every save.
  const lostText = useMemo(() => {
    if (!readyMeta || !baseRecord) return [];
    const shown = layout.tabs
      .flatMap((tab) => tab.sections)
      .flatMap((section) => section.columns)
      .flatMap((column) => column.fields)
      .map((field) => field.fieldname);
    return describeLostText(readyMeta, effectiveDoc, locale, baseRecord, new Set(shown));
  }, [baseRecord, effectiveDoc, layout, locale, readyMeta]);
  // A save, a reload, a discard or a correction ends the stop. New text needs its own save first.
  if (lostTextStop && lostText.length === 0) setLostTextStop(null);
  const lostTextRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Without another wrong field there is no field to focus, so the message gets the focus.
    if (lostTextStop?.focus) lostTextRef.current?.focus();
  }, [lostTextStop]);

  // Shows the errors. The result says whether one of the fields on the form has an error.
  const showValidationErrors = useCallback(
    (errors: Record<string, string>) => {
      setFieldErrors(errors);
      for (const tab of layout.tabs) {
        for (const section of tab.sections) {
          const firstInvalid = section.columns
            .flatMap((column) => column.fields)
            .find((field) => errors[field.fieldname]);
          if (!firstInvalid) continue;
          setActiveTabKey(tab.key);
          setCollapsedSections((previous) => ({ ...previous, [section.key]: false }));
          setValidationAttempt((previous) => ({
            fieldname: firstInvalid.fieldname,
            sequence: previous.sequence + 1,
          }));
          return true;
        }
      }
      setValidationAttempt((previous) => ({ fieldname: '', sequence: previous.sequence + 1 }));
      return false;
    },
    [layout],
  );
  /** Shared error handling for save and lifecycle actions. The user's draft is kept (SZ-11). */
  const handleActionError = useCallback(
    async (err: unknown, record: RecordDocument, meta: DocTypeMeta) => {
      if (err instanceof RecordApiError) {
        if (err.code === 'conflict') {
          let latestServerRecord: RecordDocument | undefined;
          if (record.name.length > 0) {
            try {
              const rawLatest = await adapter.getRecord({ doctype, name: record.name });
              // Review 3 Finding 4: Validate conflict latestRecord against DocTypeMeta (SZ-4).
              latestServerRecord = validateRecordAgainstMeta(rawLatest, meta);
            } catch (conflictFetchErr) {
              if (
                conflictFetchErr instanceof SchemaValidationError ||
                (conflictFetchErr instanceof RecordApiError &&
                  conflictFetchErr.code === 'invalid_response')
              ) {
                setScreenState({
                  status: 'error',
                  code: 'invalid_response',
                  message: formatRecordMessage(locale, 'invalidServerResponse'),
                });
                return;
              }
              latestServerRecord = undefined;
            }
          }
          // SZ-11: Preserve user draft values completely on conflict!
          setConflict({
            message: err.message,
            attemptedModified: record.modified ?? '',
            latestRecord: latestServerRecord,
          });
        } else if (err.code === 'validation') {
          // G-71: a server field error is shown under its field.
          const mapped = {
            ...mapServerFieldErrors(meta, err, locale),
            ...err.fieldErrors,
          };
          if (Object.keys(mapped).length > 0) {
            showValidationErrors(mapped);
          }
          setActionError({ message: err.message, code: err.code, locale });
        } else if (err.code === 'invalid_response') {
          setScreenState({
            status: 'error',
            code: 'invalid_response',
            message: err.message,
          });
        } else if (err.code === 'session_expired') {
          setScreenState({ status: 'unauthorized', reason: 'session_expired' });
        } else {
          // A 403 refuses the action, not the record on screen. The form and the draft stay.
          setActionError({ message: err.message, code: err.code, locale });
        }
      } else {
        setActionError({
          message: formatRecordMessage(locale, 'errorDefaultDescription'),
          code: 'server_error',
          locale,
        });
      }
    },
    [adapter, doctype, locale, showValidationErrors],
  );

  const handleSave = useCallback(async () => {
    if (screenState.status !== 'ready' || savingLockRef.current || uploads > 0) {
      return;
    }
    const { meta, record } = screenState;
    setActionResult(null);
    // Review 3 Finding 2: Once saved, record.name is populated so the view exits new-record mode.
    if (
      record.docstatus === 1 ||
      record.docstatus === 2 ||
      !meta.schema.fields.some(
        (field) => !isLayoutBreakFieldType(field.fieldtype) && !field.read_only,
      )
    ) {
      return;
    }
    const isNewRecord = record.name.length === 0;
    if (!isNewRecord && dirtyFields.length === 0) {
      return;
    }

    const validationErrors = validateRecordDraft(meta, effectiveDoc, locale, {
      isExistingRecord: !isNewRecord,
      baseRecord: record,
    });

    if (Object.keys(validationErrors).length > 0 || lostText.length > 0) {
      setLostTextStop({ focus: !showValidationErrors(validationErrors) });
      return;
    }

    savingLockRef.current = true;
    setIsSaving(true);
    setActionError(null);

    const payload: Record<string, unknown> = {};
    if (isNewRecord) {
      for (const field of meta.schema.fields) {
        if (!isLayoutBreakFieldType(field.fieldtype) && !field.read_only) {
          if (field.fieldname in effectiveDoc) {
            payload[field.fieldname] = effectiveDoc[field.fieldname];
          }
        }
      }
    } else {
      for (const fname of dirtyFields) {
        payload[fname] = effectiveDoc[fname];
      }
    }

    try {
      const rawSaved = await adapter.saveRecord({
        doctype,
        name: isNewRecord ? undefined : record.name,
        modified: record.modified,
        data: payload,
      });

      // Review 3 Finding 4: Validate saveRecord response against DocTypeMeta before applying (SZ-4).
      let saved: RecordDocument;
      try {
        saved = validateRecordAgainstMeta(rawSaved, meta);
      } catch (validationErr) {
        if (validationErr instanceof SchemaValidationError) {
          setScreenState({
            status: 'error',
            code: 'invalid_response',
            message: formatRecordMessage(locale, 'invalidServerResponse'),
          });
          return;
        }
        throw validationErr;
      }

      // A late answer must not change the saved record: the server copied the values again
      // when it saved. A failed save keeps the draft, so its running read stays alive.
      cancelFetches();
      // The form definition may have changed its language during the save.
      setScreenState((prev) => ({
        status: 'ready',
        meta: prev.status === 'ready' ? prev.meta : meta,
        record: saved,
      }));
      // Text that was typed during the save is not in the saved record. It stays as a new draft.
      // A copy from a record that the saved link points to does not stay: the server's copy is newer.
      const sources = new Map(copySources.current);
      const typedMeanwhile = (draft: Readonly<Record<string, unknown>>) =>
        Object.fromEntries(
          Object.entries(draft).filter(([key, value]) => {
            const source = sources.get(key);
            const link =
              source &&
              meta.schema.fields.find((field) => field.fieldname === source.linkFieldName);
            const savedCopy = link && linkedRecordKey(link, saved) === source.record;
            return !Object.is(value, draftEdits[key]) && !savedCopy;
          }),
        );
      const typed = typedMeanwhile(currentDraft.current);
      setDraftEdits(typedMeanwhile);
      // A link that changed during the save lost its read above. The form reads it again.
      currentDoc.current = effectiveDoc;
      currentDraft.current = typed;
      keepDraftOver(saved, meta.schema.fields);
      setFieldErrors({});
      setConflict(null);
      recordNameRef.current = saved.name;
      setActionResult('save');
      setTitleFocusRequest((n) => n + 1);
      onSaved?.(saved);
    } catch (err) {
      await handleActionError(err, record, meta);
    } finally {
      savingLockRef.current = false;
      setIsSaving(false);
    }
  }, [
    adapter,
    cancelFetches,
    dirtyFields,
    doctype,
    draftEdits,
    effectiveDoc,
    handleActionError,
    keepDraftOver,
    locale,
    lostText,
    onSaved,
    screenState,
    showValidationErrors,
    uploads,
  ]);

  return {
    screenState,
    setScreenState,
    draftEdits,
    setDraftEdits,
    fieldErrors,
    setFieldErrors,
    validationAttempt,
    actionError,
    setActionError,
    conflict,
    setConflict,
    formRef,
    headerRef,
    errorBannerRef,
    conflictBannerRef,
    lostTextStop,
    collapsedSections,
    setCollapsedSections,
    activeTabKey,
    setActiveTabKey,
    isSaving,
    setIsSaving,
    runningAction,
    setRunningAction,
    actionResult,
    setActionResult,
    savingLockRef,
    titleRef,
    refreshBannerRef,
    recordNameRef,
    uploads,
    uploadWait,
    setTitleFocusRequest,
    metaRefresh,
    handleRefreshRetry,
    cancelFetches,
    keepDraftOver,
    handleRetry,
    handleFieldChange,
    handleDiscard,
    effectiveDoc,
    shownErrors,
    dirtySet,
    dirtyCount,
    layout,
    lostText,
    lostTextRef,
    handleActionError,
    handleSave,
  };
}
