import { RecordLeaveGuard } from './RecordLeaveGuard';
import './RecordView.css';
import {
  CheckCircle,
  FloppyDisk,
  PencilSimple,
  Prohibit,
  SealCheck,
  WarningCircle,
} from '@phosphor-icons/react';
import { Button, ConfigProvider, Tabs } from 'antd';
import {
  type MutableRefObject,
  type ReactElement,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { ThemeModeContext } from '@/app/theme-mode';
import { ActionDialog } from '@/components/dialog';
import { useDisplayNames } from '@/shell/display-names';
import { HelpDoctype, HelpMarker } from '@/shell/help';
import { type SharedScalar } from '@/shell/screen-share/mask';
import { RecordApiError } from './adapter';
import { CATALOG_VERSION } from './catalogRegistry';
import { isLayoutBreakFieldType, type LayoutSection } from './layout';
import { formatRecordMessage, type RecordMessageKey } from './messages';
import { RecordErrorBoundary } from './RecordErrorBoundary';
import { type LeaveState, RecordNavigator } from './RecordNavigator';
import { RecordLinkProvider, type RecordLinkRenderer } from './recordLink';
import {
  EmptyRecordState,
  ErrorRecordState,
  LoadingRecordState,
  UnauthorizedRecordState,
} from './RecordStates';
import { SchemaValidationError, validateRecordAgainstMeta } from './schema';
import { buildAmendPayload } from './amend';
import {
  buildRecordAntdTheme,
  buildRecordCssVariables,
  RECORD_PHONE_MAX_WIDTH_PX,
  type RecordThemeMode,
} from './tokens';
import type {
  DocField,
  RecordAssistRequest,
  RecordDataAdapter,
  RecordDocument,
  RecordErrorCode,
  RecordLocale,
  SiteFormatting,
} from './types';
import { UploadWaitProvider } from './uploadWait';
import { RecordSectionCard } from './RecordSectionCard';
import { useRecordDraft } from './useRecordDraft';
/**
 * Measures container width against central `RECORD_PHONE_MAX_WIDTH_PX` token (Review 3 Minor 9).
 * Falls back to `window.innerWidth` in non-layout environments such as jsdom (`width === 0`).
 */
function useIsPhoneContainer(containerRef: RefObject<HTMLDivElement | null>): boolean {
  const [isPhone, setIsPhone] = useState<boolean>(() => {
    if (typeof window === 'undefined') {
      return true;
    }
    return window.innerWidth <= RECORD_PHONE_MAX_WIDTH_PX;
  });

  useEffect(() => {
    if (typeof window === 'undefined') {
      return undefined;
    }

    const handleWindowResize = () => {
      const containerWidth = containerRef.current?.getBoundingClientRect().width ?? 0;
      const effectiveWidth = containerWidth > 0 ? containerWidth : window.innerWidth;
      setIsPhone(effectiveWidth <= RECORD_PHONE_MAX_WIDTH_PX);
    };

    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined' && containerRef.current) {
      observer = new ResizeObserver((entries) => {
        const entry = entries[0];
        const observedWidth = entry ? entry.contentRect.width : 0;
        const effectiveWidth = observedWidth > 0 ? observedWidth : window.innerWidth;
        setIsPhone(effectiveWidth <= RECORD_PHONE_MAX_WIDTH_PX);
      });
      observer.observe(containerRef.current);
    }

    window.addEventListener('resize', handleWindowResize);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', handleWindowResize);
    };
  }, [containerRef]);

  return isPhone;
}

/**
 * Tracks keyboard focus modality at the document capture level so Tab entering from outside
 * `.rv-root` activates focus indicators on the very first focused control (Review 3 Minor 10).
 * Also respects `document.documentElement.dataset.focusMode` when managed by `foundation`.
 */
function useKeyboardFocusModality(): boolean {
  const [isKeyboard, setIsKeyboard] = useState<boolean>(() => {
    if (typeof document === 'undefined') {
      return false;
    }
    return document.documentElement.dataset['focusMode'] === 'keyboard';
  });

  useEffect(() => {
    if (typeof document === 'undefined') {
      return undefined;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Tab') {
        setIsKeyboard(true);
      }
    };
    const onPointerDown = () => {
      setIsKeyboard(false);
    };

    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('touchstart', onPointerDown, true);

    let attrObserver: MutationObserver | undefined;
    if (typeof MutationObserver !== 'undefined') {
      attrObserver = new MutationObserver(() => {
        const mode = document.documentElement.dataset['focusMode'];
        if (mode === 'keyboard') {
          setIsKeyboard(true);
        } else if (mode === 'pointer') {
          setIsKeyboard(false);
        }
      });
      attrObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-focus-mode'],
      });
    }

    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('touchstart', onPointerDown, true);
      attrObserver?.disconnect();
    };
  }, []);

  return isKeyboard;
}

/** Component id in the help record of the record form (G-138 `component_id`). */
export const RECORD_FORM_HELP_ID = 'record-form';

export interface RecordNavigatorConfig {
  currentIndex: number;
  totalCount: number;
  onNavigate?: ((nextIndex: number) => void) | undefined;
}

export interface RecordViewProps {
  doctype: string;
  title?: string | undefined;
  saveActionLabel?: string | undefined;
  name?: string | undefined;
  createMode?: boolean | undefined;
  /**
   * Source of the record data. The app entry builds it with the session's shared API client
   * (`createDocumentRecordAdapter({ api })`). There is no default adapter (SZ-5).
   */
  adapter: RecordDataAdapter;
  locale?: RecordLocale | undefined;
  themeMode?: RecordThemeMode | undefined;
  formatting?: SiteFormatting | undefined;
  breadcrumbs?: readonly string[] | undefined;
  navigator?: RecordNavigatorConfig | undefined;
  onSaved?: ((record: RecordDocument) => void) | undefined;
  /** "Amend" saved a copy under a new name. The app opens the address of the copy. */
  onAmended?: ((record: RecordDocument) => void) | undefined;
  /** Drawn in the header. The app's router asks here before it leaves an unsaved draft. */
  leaveGuard?: ((state: LeaveState) => ReactElement) | undefined;
  onCreateNew?: (() => void) | undefined;
  onSignIn?: (() => void) | undefined;
  /**
   * Renders the link to the target record of a read-only link field. The app supplies the
   * router's link. If omitted, the target record's name shows as plain text.
   */
  renderRecordLink?: RecordLinkRenderer | undefined;
  /**
   * Handler of the "Write with assistant" button on long text fields. The app opens the assistant
   * panel. The form does not change the field. If omitted, the button is hidden.
   */
  onAssistField?: ((request: RecordAssistRequest) => void) | undefined;
  /**
   * Receives the form's masked draft for a support share (CW-P41). Hidden field values are
   * removed before the call. If omitted, no share state is built.
   */
  onScreenState?: ((state: RecordShareState) => void) | undefined;
}

/** The form's part of the shared screen state. `draft` holds only unmasked fields. */
export interface RecordShareState {
  doctype: string;
  /** `null` if the record name is masked. */
  name: string | null;
  draft: Record<string, SharedScalar>;
  masked: string[];
}

/** Errors whose text is the panel's own, so it can be written again in another language. */
const ACTION_ERROR_TEXT: Partial<Record<RecordErrorCode, RecordMessageKey>> = {
  network: 'networkError',
  not_found: 'emptyNotFoundDescription',
  rate_limited: 'rateLimitedError',
  server_error: 'errorDefaultDescription',
  session_expired: 'unauthorizedSessionDescription',
  unauthorized: 'actionForbidden',
};

export type LifecycleKind = 'submit' | 'cancel' | 'amend';
export type ResultKind = LifecycleKind | 'save';

/** Result of a finished action. It is read out in the live region of the form. */
const RESULT_TEXT: Record<ResultKind, RecordMessageKey> = {
  save: 'saveResult',
  submit: 'submitResult',
  cancel: 'cancelResult',
  amend: 'amendResult',
};

/** A record that opens after an action. Its title gets the focus once the form is on screen. */
interface RecordArrival {
  name: string;
  result?: LifecycleKind | undefined;
}

export interface RecordViewBodyProps extends RecordViewProps {
  isPhoneViewport: boolean;
  /** Lives outside the body: the body is built again when the address moves to the amended copy. */
  arrivalRef: MutableRefObject<RecordArrival | null>;
}

function RecordViewBody(props: RecordViewBodyProps) {
  const lastField = useRef<HTMLElement | null>(null);
  const {
    doctype,
    title,
    saveActionLabel,
    locale = 'tr',
    adapter,
    formatting,
    breadcrumbs,
    navigator: navigatorCfg,
    onSaved,
    onAmended,
    leaveGuard,
    onCreateNew,
    onSignIn,
    onAssistField,
    arrivalRef,
  } = props;

  const names = useDisplayNames();
  const {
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
  } = useRecordDraft(props);
  /**
   * G-71: document lifecycle. Submit and Cancel run after a confirmation dialog. Amend saves a copy
   * of the cancelled record as a new draft linked by `amended_from`, like Frappe Desk.
   */
  const [lifecycleAsk, setLifecycleAsk] = useState<'submit' | 'cancel'>('submit');
  const [lifecycleOpen, setLifecycleOpen] = useState(false);
  const confirmLifecycleAction = (kind: 'submit' | 'cancel') => {
    setLifecycleAsk(kind);
    setLifecycleOpen(true);
  };
  const runLifecycleAction = useCallback(
    async (kind: LifecycleKind) => {
      if (screenState.status !== 'ready' || savingLockRef.current) {
        return;
      }
      const { meta, record } = screenState;
      savingLockRef.current = true;
      setIsSaving(true);
      setRunningAction(kind);
      setActionError(null);
      setActionResult(null);
      try {
        let raw: RecordDocument;
        if (kind === 'submit') {
          if (!adapter.submitRecord) return;
          raw = await adapter.submitRecord({ doctype, record });
        } else if (kind === 'cancel') {
          if (!adapter.cancelRecord) return;
          raw = await adapter.cancelRecord({ doctype, record });
        } else {
          raw = await adapter.saveRecord({ doctype, data: buildAmendPayload(meta, record) });
        }
        let next: RecordDocument;
        try {
          next = validateRecordAgainstMeta(raw, meta);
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
        // The form definition may have changed its language during the action.
        setScreenState((prev) => ({
          status: 'ready',
          meta: prev.status === 'ready' ? prev.meta : meta,
          record: next,
        }));
        cancelFetches();
        setDraftEdits({});
        setFieldErrors({});
        setConflict(null);
        setActionResult(kind);
        setTitleFocusRequest((n) => n + 1);
        if (kind === 'amend') {
          recordNameRef.current = next.name;
          arrivalRef.current = { name: next.name, result: kind };
          onSaved?.(next);
          onAmended?.(next);
        }
      } catch (err) {
        await handleActionError(err, record, meta);
      } finally {
        savingLockRef.current = false;
        setIsSaving(false);
        setRunningAction(null);
      }
    },
    [
      adapter,
      arrivalRef,
      cancelFetches,
      doctype,
      handleActionError,
      locale,
      onAmended,
      recordNameRef,
      savingLockRef,
      setActionError,
      setActionResult,
      setConflict,
      setDraftEdits,
      setFieldErrors,
      setIsSaving,
      setRunningAction,
      setScreenState,
      setTitleFocusRequest,
      onSaved,
      screenState,
    ],
  );

  const handleFieldAction = useCallback(
    async (field: DocField) => {
      if (
        screenState.status !== 'ready' ||
        savingLockRef.current ||
        !adapter.runDocAction ||
        !screenState.record.name ||
        !screenState.record.modified
      ) {
        return;
      }
      savingLockRef.current = true;
      setIsSaving(true);
      setActionError(null);
      try {
        const actionName =
          field.options && field.options.trim().length > 0 ? field.options.trim() : field.fieldname;
        const updated = await adapter.runDocAction({
          doctype,
          name: screenState.record.name,
          action: actionName,
          modified: screenState.record.modified,
        });
        if (updated) {
          const validatedUpdated = validateRecordAgainstMeta(updated, screenState.meta);
          // G-69: The draft stays over the record that the action returned.
          keepDraftOver(validatedUpdated, screenState.meta.schema.fields);
          setScreenState((prev) => ({
            status: 'ready',
            meta: prev.status === 'ready' ? prev.meta : screenState.meta,
            record: validatedUpdated,
          }));
        }
      } catch (err) {
        if (err instanceof SchemaValidationError) {
          setScreenState({
            status: 'error',
            code: 'invalid_response',
            message: formatRecordMessage(locale, 'invalidServerResponse'),
          });
          return;
        }
        setActionError(
          err instanceof RecordApiError
            ? { message: err.message, code: err.code, locale }
            : {
                message: formatRecordMessage(locale, 'errorDefaultDescription'),
                code: 'server_error',
                locale,
              },
        );
      } finally {
        savingLockRef.current = false;
        setIsSaving(false);
      }
    },
    [
      adapter,
      doctype,
      keepDraftOver,
      locale,
      screenState,
      savingLockRef,
      setActionError,
      setIsSaving,
      setScreenState,
    ],
  );

  if (screenState.status === 'loading') {
    return <LoadingRecordState locale={locale} />;
  }

  if (screenState.status === 'empty') {
    return (
      <EmptyRecordState locale={locale} reason={screenState.reason} onCreateNew={onCreateNew} />
    );
  }

  if (screenState.status === 'unauthorized') {
    return (
      <UnauthorizedRecordState locale={locale} reason={screenState.reason} onSignIn={onSignIn} />
    );
  }

  if (screenState.status === 'error') {
    return <ErrorRecordState locale={locale} message={screenState.message} onRetry={handleRetry} />;
  }

  const { meta, record } = screenState;
  const isNewRecord = record.name.length === 0;
  const titleField = meta.schema.title_field;
  const rawTitle = titleField ? effectiveDoc[titleField] : undefined;
  const displayTitle =
    title ??
    (typeof rawTitle === 'string' && rawTitle.trim().length > 0
      ? rawTitle.trim()
      : !isNewRecord
        ? record.name
        : names.doctype(meta.schema.name));

  const isRecordReadOnly = record.docstatus === 1 || record.docstatus === 2;
  const hasWritableFields = meta.schema.fields.some(
    (f) => !isLayoutBreakFieldType(f.fieldtype) && !f.read_only,
  );
  const canEdit = !isRecordReadOnly && hasWritableFields;
  const isDirty = dirtyCount > 0;
  // The adapter's 403 text speaks of viewing the record. After an action that would be wrong.
  const actionErrorKey =
    actionError && (actionError.locale !== locale || actionError.code === 'unauthorized')
      ? ACTION_ERROR_TEXT[actionError.code]
      : undefined;
  const isSubmittable = meta.schema.is_submittable === true;
  // A dirty draft is saved first. Submit is offered only for an unchanged saved draft.
  const showSubmit =
    isSubmittable &&
    adapter.submitRecord !== undefined &&
    (record.docstatus ?? 0) === 0 &&
    !isNewRecord &&
    !isDirty;
  const showCancel = isSubmittable && adapter.cancelRecord !== undefined && record.docstatus === 1;
  const showAmend = isSubmittable && record.docstatus === 2;

  const crumbItems =
    breadcrumbs ??
    [
      meta.schema.module && names.module(meta.schema.module, meta.schema.name),
      names.doctype(meta.schema.name),
      record.name,
    ].filter((item): item is string => typeof item === 'string' && item.length > 0);

  const docstatusBadge =
    record.docstatus === 1
      ? {
          className: 'rv-pill rv-pill--success',
          text: formatRecordMessage(locale, 'statusSubmitted'),
        }
      : record.docstatus === 2
        ? {
            className: 'rv-pill rv-pill--danger',
            text: formatRecordMessage(locale, 'statusCancelled'),
          }
        : {
            className: 'rv-pill rv-pill--primary',
            text: formatRecordMessage(locale, 'statusDraft'),
          };

  const loadServerVersion = () => {
    const latest = conflict?.latestRecord;
    if (!latest) {
      // The new version did not arrive with the conflict. The whole record is read again.
      arrivalRef.current = { name: record.name };
      handleRetry();
      return;
    }
    setScreenState({ status: 'ready', meta, record: latest });
    handleDiscard();
    setTitleFocusRequest((n) => n + 1);
  };

  const renderSections = (sections: readonly LayoutSection[]) =>
    sections.map((sec) => (
      <RecordSectionCard
        key={sec.key}
        section={sec}
        collapsed={collapsedSections[sec.key] === true}
        onToggleCollapse={() =>
          setCollapsedSections((prev) => ({
            ...prev,
            [sec.key]: prev[sec.key] !== true,
          }))
        }
        effectiveDoc={effectiveDoc}
        baseRecord={record}
        prefillSources={screenState.prefillSources}
        draftEdits={draftEdits}
        doctype={doctype}
        meta={meta}
        adapter={adapter}
        locale={locale}
        formatting={formatting}
        isExistingRecord={!isNewRecord}
        isRecordReadOnly={isRecordReadOnly}
        dirtySet={dirtySet}
        fieldErrors={shownErrors}
        isSaving={isSaving}
        onFieldChange={handleFieldChange}
        onFieldAction={(f) => {
          void handleFieldAction(f);
        }}
        onAssistField={onAssistField}
      />
    ));

  return (
    <form
      ref={formRef}
      onFocusCapture={({ target }) => {
        if (target.closest('[data-fieldname]') && !target.closest('a')) lastField.current = target;
      }}
      // G-139: the tour step finds the field by document type and field name.
      data-doctype={doctype}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void handleSave();
      }}
    >
      {!props.createMode && !isNewRecord && (
        <RecordLeaveGuard count={dirtyCount} locale={locale} field={lastField} />
      )}
      <ActionDialog
        open={lifecycleOpen}
        title={formatRecordMessage(
          locale,
          lifecycleAsk === 'submit' ? 'submitConfirmTitle' : 'cancelConfirmTitle',
        )}
        confirmLabel={formatRecordMessage(
          locale,
          lifecycleAsk === 'submit' ? 'submitConfirmAction' : 'cancelConfirmAction',
        )}
        cancelLabel={formatRecordMessage(locale, 'keepAction')}
        danger={lifecycleAsk === 'cancel'}
        onCancel={() => setLifecycleOpen(false)}
        // The dialog closes at once. The header button shows progress.
        onConfirm={() => {
          setLifecycleOpen(false);
          void runLifecycleAction(lifecycleAsk);
        }}
      >
        {formatRecordMessage(
          locale,
          lifecycleAsk === 'submit' ? 'submitConfirmBody' : 'cancelConfirmBody',
        )}
      </ActionDialog>
      <header ref={headerRef} className="rv-header">
        {crumbItems.length > 0 ? (
          <nav
            className="rv-header-breadcrumbs"
            aria-label={formatRecordMessage(locale, 'breadcrumbLabel')}
          >
            {crumbItems.map((crumb, idx) => (
              <span key={`${crumb}-${idx}`}>
                {idx > 0 ? ' / ' : ''}
                {crumb}
              </span>
            ))}
          </nav>
        ) : null}

        <div className="rv-header-top">
          <div className="rv-header-title-group">
            <h1 ref={titleRef} className="rv-header-title" tabIndex={-1}>
              {displayTitle}
            </h1>
            <HelpMarker
              target={{
                kind: 'component',
                componentId: RECORD_FORM_HELP_ID,
                labelKey: 'record.helpComponentLabel',
              }}
            />
            <span className={docstatusBadge.className}>{docstatusBadge.text}</span>
            {isDirty ? (
              <span className="rv-sync-badge rv-sync-badge--dirty" role="status">
                <i className="rv-dirty-dot" aria-hidden="true" />
                {formatRecordMessage(locale, 'unsavedChangesCount', { count: dirtyCount })}
              </span>
            ) : (
              <span className="rv-sync-badge">
                <CheckCircle weight="regular" />
                {formatRecordMessage(locale, 'upToDateStatus')}
              </span>
            )}
          </div>

          <div className="rv-header-actions">
            {isDirty ? (
              <Button className="rv-discard" disabled={isSaving} onClick={handleDiscard}>
                {formatRecordMessage(locale, 'discardAction')}
              </Button>
            ) : null}
            {showSubmit ? (
              <Button
                type="primary"
                icon={<SealCheck weight="regular" />}
                // While it runs the button is not disabled, so it keeps the focus.
                loading={runningAction === 'submit'}
                disabled={uploads > 0 || (isSaving && runningAction !== 'submit')}
                onClick={() => confirmLifecycleAction('submit')}
              >
                {formatRecordMessage(locale, uploads > 0 ? 'uploadWaitAction' : 'submitAction')}
              </Button>
            ) : null}
            {showCancel ? (
              <Button
                danger
                icon={<Prohibit weight="regular" />}
                // While it runs the button is not disabled, so it keeps the focus.
                loading={runningAction === 'cancel'}
                disabled={isSaving && runningAction !== 'cancel'}
                onClick={() => confirmLifecycleAction('cancel')}
              >
                {formatRecordMessage(locale, 'cancelDocAction')}
              </Button>
            ) : null}
            {showAmend ? (
              <Button
                type="primary"
                icon={<PencilSimple weight="regular" />}
                loading={runningAction === 'amend'}
                disabled={isSaving && runningAction !== 'amend'}
                onClick={() => {
                  void runLifecycleAction('amend');
                }}
              >
                {formatRecordMessage(locale, 'amendAction')}
              </Button>
            ) : null}
            {canEdit && !showSubmit ? (
              <Button
                type="primary"
                htmlType="submit"
                icon={<FloppyDisk weight="regular" />}
                loading={isSaving}
                // While it runs the button is not disabled, so it keeps the focus.
                disabled={!isSaving && (uploads > 0 || (!isDirty && !isNewRecord))}
              >
                {isSaving
                  ? formatRecordMessage(locale, 'savingAction')
                  : uploads > 0
                    ? formatRecordMessage(locale, 'uploadWaitAction')
                    : (saveActionLabel ?? formatRecordMessage(locale, 'saveAction'))}
              </Button>
            ) : null}
          </div>
        </div>

        {navigatorCfg ? (
          <div className="rv-header-toolbar">
            <RecordNavigator
              currentIndex={navigatorCfg.currentIndex}
              totalCount={navigatorCfg.totalCount}
              locale={locale}
              disabled={isSaving}
              hasUnsavedChanges={isDirty}
              onDiscardBeforeNavigate={handleDiscard}
              onNavigate={navigatorCfg.onNavigate}
            />
          </div>
        ) : null}
        {leaveGuard?.({
          dirty: isDirty,
          saving: isSaving,
          failed: Boolean(actionError ?? conflict) || Object.keys(fieldErrors).length > 0,
        })}
      </header>

      {/* Field help markers ask the server for help with this document type (G-138). */}
      <HelpDoctype.Provider value={doctype}>
        <div className="rv-body">
          {meta.catalog_version > CATALOG_VERSION ? (
            <div className="rv-banner rv-banner--warning" role="status">
              <span>
                {formatRecordMessage(locale, 'catalogVersionWarning', {
                  serverVersion: meta.catalog_version,
                  clientVersion: CATALOG_VERSION,
                })}
              </span>
            </div>
          ) : null}

          {metaRefresh.failures > 0 ? (
            <div ref={refreshBannerRef} className="rv-banner rv-banner--warning" role="alert">
              {/* A new node, so a screen reader reads a second failure too. */}
              <span key={metaRefresh.failures}>
                {formatRecordMessage(locale, 'metaRefreshFailed')}
              </span>
              <div className="rv-banner-actions">
                <Button loading={metaRefresh.retrying} onClick={handleRefreshRetry}>
                  {formatRecordMessage(locale, 'retryAction')}
                </Button>
              </div>
            </div>
          ) : null}

          {conflict ? (
            <div ref={conflictBannerRef} className="rv-banner rv-banner--conflict" role="alert">
              <div className="rv-field-header">
                <WarningCircle weight="regular" />
                <strong>{formatRecordMessage(locale, 'conflictTitle')}</strong>
              </div>
              <span>
                {formatRecordMessage(
                  locale,
                  isDirty ? 'conflictDescription' : 'conflictNoDraftDescription',
                )}
              </span>
              {conflict.latestRecord?.modified ? (
                <span className="rv-field-help">
                  {formatRecordMessage(locale, 'conflictServerVersion', {
                    version: conflict.latestRecord.modified,
                  })}
                </span>
              ) : null}
              <div className="rv-banner-actions">
                {isDirty ? (
                  <Button
                    type="primary"
                    onClick={() => {
                      if (conflict.latestRecord) {
                        keepDraftOver(conflict.latestRecord, meta.schema.fields);
                        setScreenState({ status: 'ready', meta, record: conflict.latestRecord });
                      }
                      setConflict(null);
                      setTitleFocusRequest((n) => n + 1);
                    }}
                  >
                    {formatRecordMessage(locale, 'conflictKeepDraft')}
                  </Button>
                ) : null}
                {conflict.latestRecord || !isDirty ? (
                  <Button type={isDirty ? 'default' : 'primary'} onClick={loadServerVersion}>
                    {formatRecordMessage(locale, 'conflictReloadServer')}
                  </Button>
                ) : null}
              </div>
            </div>
          ) : null}

          <div role="status" aria-live="polite" aria-atomic="true">
            {Object.keys(fieldErrors).length > 0 ? (
              <p key={validationAttempt.sequence} className="rv-banner rv-banner--error">
                {formatRecordMessage(locale, 'validationErrorCount', {
                  count: Object.keys(fieldErrors).length,
                })}
              </p>
            ) : actionResult ? (
              <span className="rv-visually-hidden">
                {formatRecordMessage(locale, RESULT_TEXT[actionResult])}
              </span>
            ) : null}
          </div>

          {lostTextStop ? (
            <div
              ref={lostTextRef}
              className="rv-banner rv-banner--error"
              role="alert"
              tabIndex={-1}
            >
              {lostText.map((sentence) => (
                <span key={sentence}>{sentence}</span>
              ))}
              <span>
                {formatRecordMessage(locale, 'unreadHelp', {
                  discard: formatRecordMessage(locale, 'discardAction'),
                })}
              </span>
            </div>
          ) : null}

          {actionError ? (
            <div ref={errorBannerRef} className="rv-banner rv-banner--error" role="alert">
              <span>
                {actionErrorKey ? formatRecordMessage(locale, actionErrorKey) : actionError.message}
              </span>
            </div>
          ) : null}

          {/* A finished action or a first save opens another record. Text typed meanwhile would be lost. */}
          <div
            className="rv-fields rv-column"
            {...(runningAction || (isSaving && !screenState.record.name) ? { inert: '' } : {})}
          >
            <UploadWaitProvider value={uploadWait}>
              {layout.hasExplicitTabs ? (
                <Tabs
                  {...(activeTabKey !== undefined ? { activeKey: activeTabKey } : {})}
                  onChange={(nextKey) => setActiveTabKey(nextKey)}
                  items={layout.tabs.map((tab) => ({
                    key: tab.key,
                    label: tab.label,
                    children: <div className="rv-column">{renderSections(tab.sections)}</div>,
                  }))}
                />
              ) : (
                layout.tabs.map((tab) => (
                  <div key={tab.key} className="rv-column">
                    {renderSections(tab.sections)}
                  </div>
                ))
              )}
            </UploadWaitProvider>
          </div>
        </div>
      </HelpDoctype.Provider>
    </form>
  );
}

export function RecordView(props: RecordViewProps) {
  // Every page with a record form follows the app's theme. A page outside the app has no theme context.
  const appTheme = useContext(ThemeModeContext);
  const themeMode: RecordThemeMode = props.themeMode ?? appTheme?.resolved ?? 'light';
  const locale: RecordLocale = props.locale ?? 'tr';
  const rootRef = useRef<HTMLDivElement | null>(null);
  const isKeyboardModality = useKeyboardFocusModality();
  const isPhoneContainer = useIsPhoneContainer(rootRef);
  const arrivalRef = useRef<RecordArrival | null>(null);
  const [boundaryResetCount, setBoundaryResetCount] = useState(0);

  const antdThemeConfig = useMemo(() => buildRecordAntdTheme(themeMode), [themeMode]);
  const cssVars = useMemo(() => buildRecordCssVariables(themeMode), [themeMode]);

  // The language is not part of the identity: a language change must keep the draft and the focus.
  const recordIdentityKey = `${props.doctype}::${props.createMode ? '__new__' : (props.name ?? '__empty__')}::${boundaryResetCount}`;

  return (
    <ConfigProvider theme={antdThemeConfig}>
      <div
        ref={rootRef}
        className="rv-root"
        data-theme={themeMode}
        data-rv-viewport={isPhoneContainer ? 'phone' : 'wide'}
        data-rv-kbd={isKeyboardModality ? 'true' : 'false'}
        style={cssVars}
      >
        <RecordErrorBoundary
          locale={locale}
          resetKey={recordIdentityKey}
          onReset={() => setBoundaryResetCount((n) => n + 1)}
        >
          <RecordLinkProvider value={props.renderRecordLink}>
            <RecordViewBody
              key={recordIdentityKey}
              {...props}
              isPhoneViewport={isPhoneContainer}
              arrivalRef={arrivalRef}
            />
          </RecordLinkProvider>
        </RecordErrorBoundary>
      </div>
    </ConfigProvider>
  );
}
