import './RecordView.css';

import {
  CaretDown,
  CaretRight,
  CheckCircle,
  FloppyDisk,
  PencilSimple,
  Prohibit,
  SealCheck,
  WarningCircle,
} from '@phosphor-icons/react';
import { Button, ConfigProvider, Tabs } from 'antd';
import {
  type CSSProperties,
  type ReactElement,
  type MutableRefObject,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  normalizeEmailInput,
  resolvePersonNameOrder,
  toE164Phone,
  useFormatting,
} from '@/app/locale';
import { ThemeModeContext } from '@/app/theme-mode';
import { ActionDialog } from '@/components/dialog';
import { focusIsLost } from '@/components/dialog/focus-return';
import { rtlIconProps } from '@/design/icon-direction';
import { useDisplayNames } from '@/shell/display-names';
import { HelpDoctype, HelpMarker } from '@/shell/help';
import { isMaskedField, maskValues, type SharedScalar } from '@/shell/screen-share/mask';

import { RecordApiError } from './adapter';
import { indexBaseRows } from './childBase';
import { evaluateFieldState } from './conditions';
import { CatalogField } from './catalog';
import { CATALOG_VERSION } from './catalogRegistry';
import { dynamicLinkDependents, normalizeDynamicLinkTarget } from './dynamicLink';
import {
  draftWithoutStaleCopies,
  emptiedGuardedCopies,
  linkedRecordKey,
  type CopySource,
} from './fetchFrom';
import { buildFormLayout, isLayoutBreakFieldType, type LayoutSection } from './layout';
import { formatRecordMessage, type RecordMessageKey } from './messages';
import { applyNewRecordContext, formatLeaveBalance, prefillSourceNote } from './prefill';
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
import { mapServerFieldErrors } from './serverFieldErrors';
import { buildAmendPayload } from './amend';
import {
  buildRecordAntdTheme,
  buildRecordCssVariables,
  RECORD_PHONE_MAX_WIDTH_PX,
  type RecordThemeMode,
} from './tokens';
import type {
  DocField,
  DocTypeMeta,
  NewRecordContext,
  RecordAssistRequest,
  RecordConflictInfo,
  RecordDataAdapter,
  RecordDocument,
  RecordErrorCode,
  RecordLocale,
  PrefillSource,
  RecordScreenState,
  SiteFormatting,
} from './types';
import { UploadWaitProvider } from './uploadWait';
import { useFetchFrom } from './useFetchFrom';
import {
  computeDirtyFields,
  isEmailDocField,
  isPhoneDocField,
  phoneOptionsFromFormatting,
  resolveRecordCountry,
  describeLostText,
  validateRecordDraft,
} from './validation';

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

function RecordSectionCard(props: {
  section: LayoutSection;
  collapsed: boolean;
  onToggleCollapse: () => void;
  effectiveDoc: Readonly<Record<string, unknown>>;
  baseRecord: Readonly<Record<string, unknown>>;
  prefillSources: Readonly<Record<string, PrefillSource>> | undefined;
  draftEdits: Readonly<Record<string, unknown>>;
  doctype: string;
  meta: DocTypeMeta;
  adapter: RecordDataAdapter;
  locale: RecordLocale;
  formatting?: SiteFormatting | undefined;
  isExistingRecord: boolean;
  isRecordReadOnly: boolean;
  dirtySet: ReadonlySet<string>;
  fieldErrors: Readonly<Record<string, string>>;
  isSaving: boolean;
  onFieldChange: (fieldname: string, nextValue: unknown) => void;
  onFieldAction: (field: DocField) => void;
  onAssistField?: ((request: RecordAssistRequest) => void) | undefined;
}) {
  const {
    section,
    collapsed,
    onToggleCollapse,
    effectiveDoc,
    baseRecord,
    prefillSources,
    draftEdits,
    doctype,
    meta,
    adapter,
    locale,
    formatting,
    isExistingRecord,
    isRecordReadOnly,
    dirtySet,
    fieldErrors,
    isSaving,
    onFieldChange,
    onFieldAction,
    onAssistField,
  } = props;

  // A closed section only hides its fields: a running upload must still reach the draft. The fields
  // are not built before the section is open for the first time.
  const [built, setBuilt] = useState(!collapsed);
  if (!collapsed && !built) setBuilt(true);
  const headingId = useId();
  const sectionLabel = section.label?.trim();
  const gridStyle = {
    '--rv-section-cols': String(section.effectiveColumnCount),
  } as CSSProperties;

  return (
    <section className="rv-section-card" aria-labelledby={sectionLabel ? headingId : undefined}>
      {sectionLabel ? (
        <div className="rv-section-header">
          <h2 id={headingId} className="rv-section-title">
            {sectionLabel}
          </h2>
          {section.collapsible ? (
            <Button
              type="text"
              icon={
                collapsed ? (
                  <CaretRight weight="regular" {...rtlIconProps('CaretRight')} />
                ) : (
                  <CaretDown weight="regular" />
                )
              }
              aria-expanded={!collapsed}
              aria-label={formatRecordMessage(locale, 'sectionCollapseToggle', {
                label: sectionLabel,
              })}
              onClick={onToggleCollapse}
            />
          ) : null}
        </div>
      ) : null}

      {section.description && !collapsed ? (
        <p className="rv-section-description">{section.description}</p>
      ) : null}

      {built ? (
        <div
          className="rv-section-grid"
          hidden={collapsed}
          style={collapsed ? { display: 'none' } : gridStyle}
        >
          {section.columns.map((col) => (
            <div key={col.key} className="rv-column">
              {col.label ? <h3 className="rv-column-title">{col.label}</h3> : null}
              {col.fields.map((field) => (
                <CatalogField
                  key={field.fieldname}
                  field={field}
                  value={effectiveDoc[field.fieldname]}
                  readOnlyDisplayValue={
                    !isExistingRecord &&
                    doctype === 'Leave Application' &&
                    field.fieldname === 'leave_balance'
                      ? formatLeaveBalance(effectiveDoc[field.fieldname], locale)
                      : undefined
                  }
                  doc={effectiveDoc}
                  doctype={doctype}
                  meta={meta}
                  adapter={adapter}
                  locale={locale}
                  formatting={formatting}
                  catalogVersion={meta.catalog_version}
                  isExistingRecord={isExistingRecord}
                  baseValue={baseRecord[field.fieldname]}
                  parentReadOnly={isRecordReadOnly}
                  isDirty={dirtySet.has(field.fieldname)}
                  isSubmitting={isSaving}
                  error={fieldErrors[field.fieldname]}
                  sourceNote={
                    field.fieldname in draftEdits
                      ? undefined
                      : prefillSourceNote(prefillSources?.[field.fieldname], locale)
                  }
                  onChange={onFieldChange}
                  onFieldAction={onFieldAction}
                  onAssistField={onAssistField}
                />
              ))}
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}

/** Failed action, in the language of the moment it failed. */
interface ActionError {
  message: string;
  code: RecordErrorCode;
  locale: RecordLocale;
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

type LifecycleKind = 'submit' | 'cancel' | 'amend';
type ResultKind = LifecycleKind | 'save';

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

interface RecordViewBodyProps extends RecordViewProps {
  isPhoneViewport: boolean;
  /** Lives outside the body: the body is built again when the address moves to the amended copy. */
  arrivalRef: MutableRefObject<RecordArrival | null>;
}

function RecordViewBody(props: RecordViewBodyProps) {
  const contextFormatting = useFormatting();
  const {
    doctype,
    title,
    saveActionLabel,
    name,
    createMode = false,
    adapter,
    locale = 'tr',
    formatting: propFormatting,
    breadcrumbs,
    navigator: navigatorCfg,
    onSaved,
    onAmended,
    leaveGuard,
    onCreateNew,
    onSignIn,
    onAssistField,
    onScreenState,
    isPhoneViewport,
    arrivalRef,
  } = props;
  const formatting = propFormatting ?? contextFormatting;

  const [screenState, setScreenState] = useState<RecordScreenState>(() =>
    !name && !createMode ? { status: 'empty', reason: 'no_record' } : { status: 'loading' },
  );
  const [reloadNonce, setReloadNonce] = useState(0);
  const names = useDisplayNames();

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
      formatting,
    });
    return Object.fromEntries(
      Object.entries(fieldErrors).map(([key, text]) => [key, current[key] ?? text]),
    );
  }, [baseRecord, effectiveDoc, fieldErrors, formatting, locale, readyMeta]);

  const dirtySet = useMemo(() => new Set(dirtyFields), [dirtyFields]);
  const dirtyCount = dirtyFields.length;

  const nameOrder = useMemo(
    () =>
      resolvePersonNameOrder({
        nameOrder: formatting?.name_order,
        region: formatting?.country_code ?? resolveRecordCountry(effectiveDoc),
        language: locale,
      }),
    [effectiveDoc, formatting?.country_code, formatting?.name_order, locale],
  );

  const layout = useMemo(() => {
    if (!readyMeta) {
      return { hasExplicitTabs: false, tabs: [] };
    }
    return buildFormLayout(readyMeta.schema.fields, {
      doc: effectiveDoc,
      isPhoneViewport,
      defaultTabLabel: formatRecordMessage(locale, 'defaultTabLabel'),
      nameOrder,
    });
  }, [effectiveDoc, isPhoneViewport, locale, nameOrder, readyMeta]);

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
      formatting,
    });

    if (Object.keys(validationErrors).length > 0 || lostText.length > 0) {
      setLostTextStop({ focus: !showValidationErrors(validationErrors) });
      return;
    }

    savingLockRef.current = true;
    setIsSaving(true);
    setActionError(null);

    const phoneOptions = phoneOptionsFromFormatting(formatting, {
      locale,
      doc: effectiveDoc,
    });
    const fieldByName = new Map(meta.schema.fields.map((field) => [field.fieldname, field]));
    const normalizeSavedValue = (fieldname: string, val: unknown): unknown => {
      const field = fieldByName.get(fieldname);
      if (!field) return val;
      if (typeof val === 'string' && val !== '') {
        if (isPhoneDocField(field)) return toE164Phone(val, phoneOptions) ?? val;
        if (isEmailDocField(field)) return normalizeEmailInput(val);
        return val;
      }
      if (field.fieldtype === 'Table' && field.options && Array.isArray(val)) {
        const childSchema = meta.child_tables[field.options];
        if (!childSchema) return val;
        const baseRows = indexBaseRows(record[fieldname]);
        return val.map((rowItem: unknown) => {
          if (typeof rowItem !== 'object' || rowItem === null) return rowItem;
          const rowRecord = rowItem as Record<string, unknown>;
          const rowName = rowRecord['name'];
          const baseRow = typeof rowName === 'string' ? baseRows.get(rowName) : undefined;
          let changed = false;
          const nextRow: Record<string, unknown> = { ...rowRecord };
          for (const childField of childSchema.fields) {
            const cell = rowRecord[childField.fieldname];
            if (typeof cell !== 'string' || cell === '') continue;
            if (isPhoneDocField(childField)) {
              const isUntouchedCell =
                !isNewRecord &&
                baseRow !== undefined &&
                Object.is(baseRow[childField.fieldname], cell);
              if (isUntouchedCell) continue;
              const normalizedCell =
                toE164Phone(
                  cell,
                  phoneOptionsFromFormatting(formatting, {
                    locale,
                    doc: rowRecord,
                    parentDoc: effectiveDoc,
                  }),
                ) ?? cell;
              if (normalizedCell !== cell) {
                nextRow[childField.fieldname] = normalizedCell;
                changed = true;
              }
            } else if (isEmailDocField(childField)) {
              const normalizedEmail = normalizeEmailInput(cell);
              if (normalizedEmail !== cell) {
                nextRow[childField.fieldname] = normalizedEmail;
                changed = true;
              }
            }
          }
          return changed ? nextRow : rowItem;
        });
      }
      return val;
    };

    const payload: Record<string, unknown> = {};
    if (isNewRecord) {
      for (const field of meta.schema.fields) {
        if (!isLayoutBreakFieldType(field.fieldtype) && !field.read_only) {
          if (field.fieldname in effectiveDoc) {
            payload[field.fieldname] = normalizeSavedValue(
              field.fieldname,
              effectiveDoc[field.fieldname],
            );
          }
        }
      }
    } else {
      for (const fname of dirtyFields) {
        payload[fname] = normalizeSavedValue(fname, effectiveDoc[fname]);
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
    formatting,
    handleActionError,
    keepDraftOver,
    locale,
    lostText,
    onSaved,
    screenState,
    showValidationErrors,
    uploads,
  ]);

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
    [adapter, doctype, keepDraftOver, locale, screenState],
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
  const shownName = names.record(meta.schema.name, record.name);
  const displayTitle =
    title ??
    (typeof rawTitle === 'string' && rawTitle.trim().length > 0 && rawTitle.trim() !== record.name
      ? rawTitle.trim()
      : !isNewRecord
        ? shownName
        : names.title(meta.schema.name));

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
      // The raw module name would only flash before the menu data arrives.
      names.known && meta.schema.module && names.module(meta.schema.module, meta.schema.name),
      names.title(meta.schema.name),
      shownName,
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
      // G-139: the tour step finds the field by document type and field name.
      data-doctype={doctype}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void handleSave();
      }}
    >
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
