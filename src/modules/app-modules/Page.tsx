import { Alert } from 'antd';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';

import { ApiError } from '@/api';
import { BottomSheet, Button, Checkbox, Select } from '@/components/controls';
import { useCompactLayout } from '@/shell/layout/useMedia';
import type { TourDefinition } from '@/shell/tour/model';
import { createMemoryTourStore, type TourStore } from '@/shell/tour/store';
import { TourPanel, TourRestartButton } from '@/shell/tour/TourPanel';
import { useTour } from '@/shell/tour/useTour';

import { isReadOnly } from '../access';
import { useModule } from '../context';
import { failureKind, type FailureKind } from '../data';
import { ModuleFrame } from '../shared';
import './app-modules.css';
import { useAppModulesCopy, useModulesMessage } from './messages';
import {
  moduleTourFor,
  realtimePercent,
  type AppModulesClient,
  type ListedModule,
  type ModuleApprovalCheck,
  type ModuleInstallCheck,
  type ModuleRemovalPreview,
  type ModuleSetupResult,
} from './model';

type StatusFilter = 'all' | 'enabled' | 'disabled';
const EMPTY_ITEMS: readonly ListedModule[] = [];

type PreEnableState =
  | { phase: 'loading' }
  | { phase: 'ready'; install: ModuleInstallCheck; approval: ModuleApprovalCheck }
  | { phase: 'forbidden' }
  | { phase: 'failed' };

type ReviewPanel =
  | { kind: 'enable'; module: string }
  | { kind: 'disable'; module: string }
  | {
      kind: 'remove';
      module: string;
      preview:
        | { phase: 'loading' }
        | { phase: 'ready'; data: ModuleRemovalPreview }
        | { phase: 'failed'; error: FailureKind };
    };

function extractRoles(profile: unknown): readonly string[] | undefined {
  if (typeof profile !== 'object' || profile === null) return undefined;
  const roles = (profile as { roles?: unknown }).roles;
  return Array.isArray(roles) && roles.every((r) => typeof r === 'string') ? roles : undefined;
}

function ActiveModuleTour({
  definition,
  store,
  footerHost,
}: {
  definition: TourDefinition;
  store: TourStore;
  footerHost: HTMLElement | null;
}) {
  const tour = useTour({ definition, store, autoStart: true });
  const wasOpenRef = useRef(false);
  const restartWrapRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    if (wasOpenRef.current && !tour.open && footerHost) {
      if (!document.activeElement || document.activeElement === document.body) {
        restartWrapRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
      }
    }
    wasOpenRef.current = tour.open;
  }, [tour.open, footerHost]);

  return (
    <>
      {!tour.open &&
        footerHost &&
        createPortal(
          <div ref={restartWrapRef} className="app-modules-review-actions">
            <TourRestartButton tour={tour} />
          </div>,
          footerHost,
        )}
      <TourPanel tour={tour} />
    </>
  );
}

function formatCheckTexts(
  check: PreEnableState | undefined,
  m: ReturnType<typeof useModulesMessage>,
  copy: ReturnType<typeof useAppModulesCopy>,
): {
  lines: string[];
  tableLines: string[];
  sheetClosedLines: string[];
  canEnable: boolean;
  blockReason: string | null;
} {
  if (!check || check.phase === 'loading') {
    const loading = [m('mod.chk.load')];
    return {
      lines: loading,
      tableLines: loading,
      sheetClosedLines: loading,
      canEnable: false,
      blockReason: null,
    };
  }
  if (check.phase === 'forbidden') {
    return {
      lines: [copy.forbidden],
      tableLines: [copy.statusUnknown],
      sheetClosedLines: [],
      canEnable: false,
      blockReason: copy.forbidden,
    };
  }
  if (check.phase === 'failed') {
    const failedText = m('mod.chk.err');
    return {
      lines: [failedText],
      tableLines: [copy.statusUnknown],
      sheetClosedLines: [],
      canEnable: false,
      blockReason: failedText,
    };
  }
  const { install, approval } = check;
  const installLine = install.compatible
    ? m('mod.chk.comp', {
        core: install.core_version,
        range: install.supported_range ?? install.core_version,
      })
    : (install.message ??
      (install.supported_range
        ? m('mod.chk.incomp', {
            range: install.supported_range,
            core: install.core_version,
          })
        : m('mod.chk.noRange')));
  const approvalLine = approval.approved
    ? approval.version
      ? m('mod.chk.app', { version: approval.version })
      : m('mod.chk.appOpen')
    : (approval.message ?? m('mod.chk.unapp', { version: approval.version ?? '-' }));

  const reasons: string[] = [];
  if (!install.compatible) reasons.push(installLine);
  if (!approval.approved) reasons.push(approvalLine);

  const conciseLines = [
    install.compatible ? installLine : copy.moduleCoreIncompatible,
    approval.approved ? approvalLine : copy.moduleVersionUnapproved,
  ];

  return {
    lines: [installLine, approvalLine],
    tableLines: conciseLines,
    sheetClosedLines: conciseLines,
    canEnable: install.compatible && approval.approved,
    blockReason: reasons.length > 0 ? reasons.join(' ') : null,
  };
}

export default function AppModulesPage() {
  const env = useModule();
  const copy = useAppModulesCopy();
  const m = useModulesMessage();
  const compact = useCompactLayout();
  const knownRoles = env?.profile?.roles;
  const getProfile = env?.client?.getProfile;
  const filterId = useId();
  const idPrefix = useId();

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [attempt, setAttempt] = useState(0);
  const loadClient = env?.client?.appModules;
  const roleModeKey = knownRoles ? (isReadOnly(knownRoles) ? 'ro' : 'rw') : 'auto';
  const requestKey = `${attempt}:${roleModeKey}`;
  const [loaded, setLoaded] = useState<{
    key: string;
    loadClient: typeof loadClient;
    state:
      | { phase: 'failed'; error: FailureKind }
      | { phase: 'ready'; client: AppModulesClient; items: ListedModule[]; readOnly: boolean };
  } | null>(null);
  const clientState = useMemo(
    () =>
      !loadClient
        ? ({ phase: 'unavailable' } as const)
        : loaded?.key === requestKey && loaded.loadClient === loadClient
          ? loaded.state
          : ({ phase: 'loading' } as const),
    [loadClient, loaded, requestKey],
  );
  const readOnly = knownRoles
    ? isReadOnly(knownRoles)
    : clientState.phase === 'ready'
      ? clientState.readOnly
      : false;

  const [checks, setChecks] = useState<Record<string, PreEnableState>>({});
  const [selectedName, setSelectedName] = useState<string | null>(null);
  const [review, setReview] = useState<ReviewPanel | null>(null);
  const [removalAck, setRemovalAck] = useState(false);
  const [removalStatus, setRemovalStatus] = useState<string | null>(null);
  const [stateBusy, setStateBusy] = useState<string | null>(null);
  const [setupBusy, setSetupBusy] = useState<string | null>(null);
  const [setupProgress, setSetupProgress] = useState<number | null>(null);
  const [setupResult, setSetupResult] = useState<ModuleSetupResult | null>(null);
  const [setupFooterHost, setSetupFooterHost] = useState<HTMLDivElement | null>(null);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [activeTour, setActiveTour] = useState<{
    key: number;
    module: string;
    definition: TourDefinition;
  } | null>(null);

  const knownModulesRef = useRef<Map<string, ListedModule>>(new Map());
  const rowButtonsRef = useRef<Map<string, HTMLButtonElement>>(new Map());
  const wideActionsRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const tableScrollRef = useRef<HTMLDivElement | null>(null);
  const sheetActionsRef = useRef<HTMLDivElement | null>(null);
  const confirmSubmitRef = useRef<HTMLButtonElement | null>(null);
  const pendingFocusRef = useRef<{
    surface: 'table' | 'sheet';
    module: string;
    kind: 'action' | 'confirm';
  } | null>(null);
  const activeSheetOpenerRef = useRef<HTMLElement | null>(null);
  const lastCompactModuleRef = useRef<string | null>(null);
  const focusedModuleRef = useRef<string | null>(null);
  const reviewModuleRef = useRef<string | null>(null);
  const prevCompactRef = useRef(compact);
  const reviewOpenerRef = useRef<HTMLElement | null>(null);
  const reviewHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const tourRunCounterRef = useRef(0);
  const fallbackTourStore = useMemo(() => createMemoryTourStore(), []);

  useLayoutEffect(() => {
    reviewModuleRef.current = review?.module ?? null;
  }, [review]);

  const loadModuleCheck = useCallback(
    async (client: AppModulesClient, moduleName: string, signal?: AbortSignal) => {
      setChecks((prev) => ({ ...prev, [moduleName]: { phase: 'loading' } }));
      try {
        const opts = signal ? { signal } : {};
        const [install, approval] = await Promise.all([
          client.checkInstall(moduleName, opts),
          client.checkApproval(moduleName, opts),
        ]);
        if (signal?.aborted) return;
        setChecks((prev) => ({
          ...prev,
          [moduleName]: { phase: 'ready', install, approval },
        }));
      } catch (error) {
        if (signal?.aborted) return;
        const phase =
          error instanceof ApiError && error.kind === 'forbidden' ? 'forbidden' : 'failed';
        setChecks((prev) => ({ ...prev, [moduleName]: { phase } }));
      }
    },
    [],
  );

  const assembleModules = useCallback(
    async (
      client: AppModulesClient,
      isUserReadOnly: boolean,
      signal?: AbortSignal,
    ): Promise<ListedModule[]> => {
      const opts = signal ? { signal } : {};
      const [manifest, installedApps] = await Promise.all([
        client.getManifest(opts),
        client.listInstalledApps ? client.listInstalledApps(opts) : Promise.resolve([]),
      ]);
      const openByName = new Map<string, ListedModule>();
      for (const app of manifest.apps) {
        const entry: ListedModule = { ...app, enabled: true };
        openByName.set(app.name, entry);
        knownModulesRef.current.set(app.name, entry);
      }

      const closedCandidates = new Set<string>();
      for (const appName of installedApps) {
        if (!openByName.has(appName)) closedCandidates.add(appName);
      }
      for (const prevName of knownModulesRef.current.keys()) {
        if (!openByName.has(prevName)) closedCandidates.add(prevName);
      }

      const closedItems: ListedModule[] = [];
      if (!isUserReadOnly && closedCandidates.size > 0) {
        const probed = await Promise.all(
          [...closedCandidates].map(async (candidate) => {
            try {
              const preview = await client.previewRemoval(candidate, opts);
              const previous = knownModulesRef.current.get(candidate);
              const entry: ListedModule = {
                name: candidate,
                enabled: preview.enabled,
                screens: previous?.screens ?? [],
                help_topics: previous?.help_topics ?? [],
                tools: previous?.tools ?? [],
              };
              knownModulesRef.current.set(candidate, entry);
              return entry;
            } catch (error) {
              if (error instanceof ApiError && error.kind === 'forbidden') return null;
              throw error;
            }
          }),
        );
        for (const item of probed) {
          if (item) closedItems.push(item);
        }
      }

      return [...openByName.values(), ...closedItems].sort((a, b) =>
        a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
      );
    },
    [],
  );

  useEffect(() => {
    if (!loadClient) return undefined;
    const ctrl = new AbortController();
    const resolveRoles = knownRoles
      ? Promise.resolve(knownRoles)
      : getProfile
        ? getProfile({ signal: ctrl.signal }).then(extractRoles, () => undefined)
        : Promise.resolve(undefined);

    Promise.all([loadClient(), resolveRoles])
      .then(async ([client, resolvedRoles]) => {
        if (ctrl.signal.aborted) return;
        const userReadOnly = isReadOnly(resolvedRoles);
        const items = await assembleModules(client, userReadOnly, ctrl.signal);
        if (ctrl.signal.aborted) return;
        setLoaded({
          key: requestKey,
          loadClient,
          state: { phase: 'ready', client, items, readOnly: userReadOnly },
        });
        if (!userReadOnly) {
          for (const item of items) {
            void loadModuleCheck(client, item.name, ctrl.signal);
          }
        }
      })
      .catch((error: unknown) => {
        if (ctrl.signal.aborted) return;
        setLoaded({
          key: requestKey,
          loadClient,
          state: { phase: 'failed', error: failureKind(error) },
        });
      });
    return () => ctrl.abort();
  }, [loadClient, knownRoles, getProfile, requestKey, assembleModules, loadModuleCheck]);

  const reviewKey = review ? `${review.kind}:${review.module}` : null;
  useLayoutEffect(() => {
    if (reviewKey) {
      reviewHeadingRef.current?.focus();
    }
  }, [reviewKey]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onResize = () => {
      if (window.innerWidth > 767 && window.innerHeight > 499) {
        setSelectedName(null);
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useLayoutEffect(() => {
    const prevCompact = prevCompactRef.current;
    if (prevCompact === compact) return;
    prevCompactRef.current = compact;
    if (review) {
      if (!prevCompact && compact) {
        activeSheetOpenerRef.current = rowButtonsRef.current.get(review.module) ?? null;
        lastCompactModuleRef.current = review.module;
      }
      reviewHeadingRef.current?.focus();
      return;
    }
    if (!prevCompact && compact && focusedModuleRef.current) {
      rowButtonsRef.current.get(focusedModuleRef.current)?.focus();
      return;
    }
    if (prevCompact && !compact) {
      const targetModule = lastCompactModuleRef.current ?? focusedModuleRef.current;
      if (targetModule) {
        const container = wideActionsRef.current.get(targetModule);
        const firstAction = container?.querySelector<HTMLButtonElement>('button:not(:disabled)');
        (firstAction ?? tableScrollRef.current)?.focus();
      }
    }
  }, [compact, review]);

  useLayoutEffect(() => {
    if (stateBusy !== null || setupBusy !== null || !pendingFocusRef.current) return;
    const target = pendingFocusRef.current;
    pendingFocusRef.current = null;
    if (target.kind === 'confirm') {
      confirmSubmitRef.current?.focus();
      return;
    }
    const container =
      target.surface === 'sheet'
        ? sheetActionsRef.current
        : wideActionsRef.current.get(target.module);
    const btn = container?.querySelector<HTMLButtonElement>('button:not(:disabled)');
    btn?.focus();
  }, [stateBusy, setupBusy]);

  const closeReview = useCallback(
    (restoreFocus = true) => {
      const closingModule = reviewModuleRef.current;
      setReview(null);
      setRemovalAck(false);
      setRemovalStatus(null);
      if (!restoreFocus) return;
      if (reviewOpenerRef.current?.isConnected) {
        reviewOpenerRef.current.focus();
        return;
      }
      if (!closingModule) return;
      if (compact) {
        if (selectedName === closingModule) {
          sheetActionsRef.current
            ?.querySelector<HTMLButtonElement>('button:not(:disabled)')
            ?.focus();
        } else {
          activeSheetOpenerRef.current = rowButtonsRef.current.get(closingModule) ?? null;
        }
      } else {
        const container = wideActionsRef.current.get(closingModule);
        const firstAction = container?.querySelector<HTMLButtonElement>('button:not(:disabled)');
        (firstAction ?? tableScrollRef.current)?.focus();
      }
    },
    [compact, selectedName],
  );

  const openConfirm = useCallback(
    (kind: 'enable' | 'disable', moduleName: string, opener: HTMLElement) => {
      reviewOpenerRef.current = opener;
      setNotice(null);
      setSetupResult(null);
      setActiveTour(null);
      setRemovalAck(false);
      setRemovalStatus(null);
      setReview({ kind, module: moduleName });
    },
    [],
  );

  const openRemovalPreview = useCallback(
    (moduleName: string, opener: HTMLElement) => {
      if (clientState.phase !== 'ready') return;
      const { client } = clientState;
      reviewOpenerRef.current = opener;
      setNotice(null);
      setSetupResult(null);
      setActiveTour(null);
      setRemovalAck(false);
      setRemovalStatus(null);
      setReview({ kind: 'remove', module: moduleName, preview: { phase: 'loading' } });
      client
        .previewRemoval(moduleName)
        .then((data) => {
          setReview((current) =>
            current?.kind === 'remove' && current.module === moduleName
              ? { kind: 'remove', module: moduleName, preview: { phase: 'ready', data } }
              : current,
          );
        })
        .catch((error: unknown) => {
          setReview((current) =>
            current?.kind === 'remove' && current.module === moduleName
              ? {
                  kind: 'remove',
                  module: moduleName,
                  preview: { phase: 'failed', error: failureKind(error) },
                }
              : current,
          );
        });
    },
    [clientState],
  );

  const confirmStateChange = useCallback(
    async (moduleName: string, nextEnabled: boolean) => {
      if (clientState.phase !== 'ready' || stateBusy) return;
      const { client } = clientState;
      const surface: 'table' | 'sheet' = compact ? 'sheet' : 'table';
      setStateBusy(moduleName);
      setNotice(null);
      setSetupResult(null);
      setActiveTour(null);
      try {
        await client.setState(moduleName, nextEnabled);
        const nextItems = await assembleModules(client, readOnly);
        setLoaded({
          key: requestKey,
          loadClient,
          state: { phase: 'ready', client, items: nextItems, readOnly },
        });
        if (!readOnly) {
          void loadModuleCheck(client, moduleName);
        }
        setReview(null);
        pendingFocusRef.current = { surface, module: moduleName, kind: 'action' };
        env?.refreshNavigation?.();
        setNotice({
          kind: 'success',
          text: m(nextEnabled ? 'mod.ok.on' : 'mod.ok.off', {
            module: moduleName,
          }),
        });
      } catch (error) {
        pendingFocusRef.current = { surface, module: moduleName, kind: 'confirm' };
        setNotice({ kind: 'error', text: copy[failureKind(error, true)] });
      } finally {
        setStateBusy(null);
      }
    },
    [
      clientState,
      stateBusy,
      compact,
      assembleModules,
      readOnly,
      requestKey,
      loadClient,
      loadModuleCheck,
      env,
      m,
      copy,
    ],
  );

  const runSetupFor = useCallback(
    async (item: ListedModule) => {
      if (clientState.phase !== 'ready' || setupBusy) return;
      const { client } = clientState;
      const surface: 'table' | 'sheet' = compact ? 'sheet' : 'table';
      setSetupBusy(item.name);
      setSetupProgress(null);
      setSetupResult(null);
      setActiveTour(null);
      setNotice(null);
      const stopRealtime = env?.realtime?.onAgentJob((update) => {
        const pct = realtimePercent(update);
        if (pct !== null) setSetupProgress(pct);
      });
      try {
        const result = await client.runSetup(item.name);
        setSetupResult(result);
        const tourDef = moduleTourFor(item, m);
        if (tourDef) {
          if (!compact) {
            pendingFocusRef.current = { surface: 'table', module: item.name, kind: 'action' };
          }
          closeReview(false);
          setSelectedName(null);
          lastCompactModuleRef.current = null;
          tourRunCounterRef.current += 1;
          setActiveTour({
            key: tourRunCounterRef.current,
            module: item.name,
            definition: tourDef,
          });
        } else {
          pendingFocusRef.current = { surface, module: item.name, kind: 'action' };
          setActiveTour(null);
        }
      } catch (error) {
        pendingFocusRef.current = { surface, module: item.name, kind: 'action' };
        setNotice({ kind: 'error', text: copy[failureKind(error, true)] });
      } finally {
        stopRealtime?.();
        setSetupBusy(null);
        setSetupProgress(null);
      }
    },
    [clientState, setupBusy, compact, env?.realtime, m, copy, closeReview],
  );

  const items = clientState.phase === 'ready' ? clientState.items : EMPTY_ITEMS;
  const filteredItems = useMemo(
    () =>
      items.filter((item) =>
        statusFilter === 'all' ? true : statusFilter === 'enabled' ? item.enabled : !item.enabled,
      ),
    [items, statusFilter],
  );

  const activeSheetName = compact ? (selectedName ?? review?.module ?? null) : null;
  const selectedItem = useMemo(
    () => (activeSheetName ? (items.find((item) => item.name === activeSheetName) ?? null) : null),
    [activeSheetName, items],
  );

  const tourStore =
    clientState.phase === 'ready' && clientState.client.tourStore
      ? clientState.client.tourStore
      : fallbackTourStore;

  const renderActions = (item: ListedModule, surface: 'table' | 'sheet') => {
    if (readOnly) return null;
    const check = checks[item.name];
    const { canEnable, blockReason } = formatCheckTexts(check, m, copy);
    const reasonId = `${idPrefix}-reason-${surface}-${item.name}`;
    const isChanging = stateBusy === item.name;
    const isRunningSetup = setupBusy === item.name;

    return (
      <div
        className="app-modules-actions-row"
        ref={
          surface === 'table'
            ? (el) => {
                if (el) wideActionsRef.current.set(item.name, el);
                else wideActionsRef.current.delete(item.name);
              }
            : (el) => {
                sheetActionsRef.current = el;
              }
        }
      >
        {item.enabled ? (
          <>
            <Button
              loading={isRunningSetup}
              aria-busy={isRunningSetup}
              disabled={isChanging || isRunningSetup}
              onClick={() => void runSetupFor(item)}
            >
              {isRunningSetup ? copy.processing : m('mod.act.setup')}
            </Button>
            <Button
              disabled={isChanging || isRunningSetup}
              onClick={(event) => openConfirm('disable', item.name, event.currentTarget)}
            >
              {m('mod.act.off')}
            </Button>
            {check?.phase === 'failed' && clientState.phase === 'ready' && (
              <Button onClick={() => void loadModuleCheck(clientState.client, item.name)}>
                {copy.retry}
              </Button>
            )}
          </>
        ) : (
          <div className="app-modules-enable-group">
            <Button
              type="primary"
              disabled={!canEnable || isChanging}
              aria-describedby={blockReason ? reasonId : undefined}
              onClick={(event) => openConfirm('enable', item.name, event.currentTarget)}
            >
              {m('mod.act.on')}
            </Button>
            {blockReason && (
              <p id={reasonId} className="app-modules-disable-reason">
                {blockReason}
              </p>
            )}
            {check?.phase === 'failed' && clientState.phase === 'ready' && (
              <Button onClick={() => void loadModuleCheck(clientState.client, item.name)}>
                {copy.retry}
              </Button>
            )}
          </div>
        )}
        <Button
          danger
          disabled={isChanging || isRunningSetup}
          onClick={(event) => openRemovalPreview(item.name, event.currentTarget)}
        >
          {copy.removeModule}
        </Button>
      </div>
    );
  };

  const renderReviewPanel = (forModule?: string) => {
    if (!review || (forModule !== undefined && review.module !== forModule)) return null;
    const headingId = `${idPrefix}-review-${review.kind}-${review.module}`;

    const onReviewKeyDown = (event: KeyboardEvent<HTMLElement>) => {
      if (event.key === 'Escape' && !compact) {
        event.preventDefault();
        event.stopPropagation();
        closeReview(true);
      }
    };

    if (review.kind === 'enable' || review.kind === 'disable') {
      const enabling = review.kind === 'enable';
      const titleText = m(enabling ? 'mod.cfm.onTitle' : 'mod.cfm.offTitle', {
        module: review.module,
      });
      const bodyText = m(enabling ? 'mod.cfm.onBody' : 'mod.cfm.offBody', {
        module: review.module,
      });
      const checkInfo = enabling ? formatCheckTexts(checks[review.module], m, copy) : null;
      const saving = stateBusy === review.module;

      return (
        <section
          className="app-modules-review"
          role="region"
          aria-labelledby={headingId}
          onKeyDown={onReviewKeyDown}
        >
          <h2 id={headingId} ref={reviewHeadingRef} tabIndex={-1}>
            {titleText}
          </h2>
          {checkInfo && (
            <div className="app-modules-checks">
              {checkInfo.lines.map((line) => (
                <p key={line}>{line}</p>
              ))}
            </div>
          )}
          <p>{bodyText}</p>
          <div className="app-modules-review-actions">
            <Button
              ref={confirmSubmitRef}
              type="primary"
              loading={saving}
              aria-busy={saving}
              disabled={saving || (enabling && checkInfo !== null && !checkInfo.canEnable)}
              onClick={() => void confirmStateChange(review.module, enabling)}
            >
              {saving ? copy.processing : m(enabling ? 'mod.cfm.onAct' : 'mod.cfm.offAct')}
            </Button>
            <Button disabled={saving} onClick={() => closeReview(true)}>
              {m('collection.bulk.cancel')}
            </Button>
          </div>
        </section>
      );
    }

    const removalTitle = m('mod.rm.title', { module: review.module });
    return (
      <section
        className="app-modules-review"
        role="region"
        aria-labelledby={headingId}
        onKeyDown={onReviewKeyDown}
      >
        <h2 id={headingId} ref={reviewHeadingRef} tabIndex={-1}>
          {removalTitle}
        </h2>
        {review.preview.phase === 'loading' ? (
          <p role="status">{m('collection.state.loading')}</p>
        ) : review.preview.phase === 'failed' ? (
          <>
            <Alert role="alert" type="error" message={copy[review.preview.error]} />
            <div className="app-modules-review-actions">
              <Button
                onClick={(event) =>
                  openRemovalPreview(review.module, reviewOpenerRef.current ?? event.currentTarget)
                }
              >
                {copy.retry}
              </Button>
              <Button onClick={() => closeReview(true)}>{m('collection.bulk.cancel')}</Button>
            </div>
          </>
        ) : (
          <>
            <p>
              {m('mod.rm.sum', {
                doctypes: review.preview.data.doctype_count,
                records: review.preview.data.record_count,
              })}
            </p>
            <p>{m('mod.rm.ro')}</p>
            {review.preview.data.doctypes.length === 0 ? (
              <p>{m('collection.state.empty')}</p>
            ) : (
              <div
                className="module-scroll"
                data-scroll-x
                tabIndex={0}
                role="region"
                aria-label={copy.doctype}
              >
                <table className="app-modules-doctypes">
                  <thead>
                    <tr>
                      <th scope="col">{copy.doctype}</th>
                      <th scope="col">{m('collection.pivot.countColumn')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {review.preview.data.doctypes.map((row) => (
                      <tr key={row.doctype}>
                        <td>{row.doctype}</td>
                        <td>{row.records}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <Checkbox
              checked={removalAck}
              onChange={(event) => {
                setRemovalAck(event.target.checked);
                setRemovalStatus(null);
              }}
            >
              {m('collection.bulk.previewAck')}
            </Checkbox>
            <div className="app-modules-review-actions">
              <Button
                danger
                disabled={!removalAck}
                onClick={() => setRemovalStatus(m('mod.rm.nc'))}
              >
                {m('mod.rm.act')}
              </Button>
              <Button onClick={() => closeReview(true)}>{m('collection.bulk.cancel')}</Button>
            </div>
            {removalStatus && <p role="status">{removalStatus}</p>}
          </>
        )}
      </section>
    );
  };

  const renderSetupFeedback = (forModule?: string) => {
    const showProgress =
      setupProgress !== null && (forModule === undefined || setupBusy === forModule);
    const showResult =
      setupResult !== null && (forModule === undefined || setupResult.module === forModule);
    if (!showProgress && !showResult) return null;

    return (
      <div className="app-modules-review">
        {showProgress && (
          <div
            role="progressbar"
            aria-label={m('mod.set.prog')}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={setupProgress}
            className="app-modules-progress"
          >
            <div
              className="app-modules-progress-fill"
              style={{ inlineSize: `${setupProgress}%` }}
            />
          </div>
        )}
        {showResult && (
          <>
            <div className="app-modules-setup-result" role="status">
              <h2>{m('mod.set.title', { module: setupResult.module })}</h2>
              {setupResult.steps.length === 0 ? (
                <p>{m('mod.set.empty')}</p>
              ) : (
                <ul className="app-modules-records">
                  {setupResult.steps.map((step) => (
                    <li key={step.id}>
                      {m(step.status === 'ran' ? 'mod.set.ran' : 'mod.set.skip', { step: step.id })}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {activeTour?.module === setupResult.module && <div ref={setSetupFooterHost} />}
          </>
        )}
      </div>
    );
  };

  const noticeAlert = notice ? (
    <div role={notice.kind === 'error' ? 'alert' : 'status'}>
      <Alert type={notice.kind} message={notice.text} />
    </div>
  ) : null;

  return (
    <ModuleFrame title={m('mod.title')}>
      <p>{m('mod.intro')}</p>
      {readOnly && <Alert type="info" message={copy.readOnlySection} />}
      {selectedItem === null && noticeAlert}

      {clientState.phase === 'loading' ? (
        <p role="status">{copy.loading}</p>
      ) : clientState.phase === 'unavailable' ? (
        <Alert type="info" message={copy.unavailable} />
      ) : clientState.phase === 'failed' ? (
        <div className="module-stack">
          <Alert role="alert" type="error" message={copy[clientState.error]} />
          <Button onClick={() => setAttempt((n) => n + 1)}>{copy.retry}</Button>
        </div>
      ) : items.length === 0 ? (
        <p>{m('mod.empty')}</p>
      ) : (
        <>
          <div className="app-modules-toolbar">
            <label htmlFor={filterId} className="app-modules-filter-label">
              {m('mod.flt.label')}
            </label>
            <Select<StatusFilter>
              id={filterId}
              className="app-modules-filter-select"
              value={statusFilter}
              onChange={setStatusFilter}
              options={[
                { value: 'all', label: m('collection.filters.all') },
                { value: 'enabled', label: copy.active },
                { value: 'disabled', label: copy.inactive },
              ]}
            />
          </div>

          {filteredItems.length === 0 ? (
            <p>{m('mod.emptyFlt')}</p>
          ) : compact ? (
            <>
              <ul className="app-modules-list" aria-label={m('mod.list')}>
                {filteredItems.map((item) => (
                  <li key={item.name} className="app-modules-list-item">
                    <button
                      type="button"
                      data-focus-key={`app-module-${item.name}`}
                      ref={(el) => {
                        if (el) rowButtonsRef.current.set(item.name, el);
                        else rowButtonsRef.current.delete(item.name);
                      }}
                      className="app-modules-row-btn"
                      onFocus={() => {
                        focusedModuleRef.current = item.name;
                      }}
                      onClick={(event) => {
                        activeSheetOpenerRef.current = event.currentTarget;
                        lastCompactModuleRef.current = item.name;
                        setSelectedName(item.name);
                        if (review && review.module !== item.name) closeReview(false);
                      }}
                    >
                      <span className="app-modules-row-name">{item.name}</span>{' '}
                      <span
                        className="app-modules-status"
                        data-enabled={item.enabled ? 'true' : 'false'}
                      >
                        {item.enabled ? copy.active : copy.inactive}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>

              <BottomSheet
                open={selectedItem !== null}
                title={selectedItem?.name ?? ''}
                returnFocus={activeSheetOpenerRef}
                onClose={() => {
                  closeReview(false);
                  setSelectedName(null);
                  lastCompactModuleRef.current = null;
                }}
              >
                {selectedItem && (
                  <div className="app-modules-sheet-stack">
                    {noticeAlert}
                    <dl className="app-modules-meta">
                      <div>
                        <dt>{copy.moduleStatusColumn}</dt>
                        <dd>
                          <span
                            className="app-modules-status"
                            data-enabled={selectedItem.enabled ? 'true' : 'false'}
                          >
                            {selectedItem.enabled ? copy.active : copy.inactive}
                          </span>
                        </dd>
                      </div>
                      <div>
                        <dt>{m('mod.col.items')}</dt>
                        <dd>
                          {selectedItem.enabled
                            ? m('mod.cnt.sum', {
                                screens: selectedItem.screens.length,
                                topics: selectedItem.help_topics.length,
                                tools: selectedItem.tools.length,
                              })
                            : m('mod.cnt.closed')}
                        </dd>
                      </div>
                    </dl>

                    {!readOnly &&
                      (() => {
                        const sheetChecks = formatCheckTexts(checks[selectedItem.name], m, copy);
                        const lines = selectedItem.enabled
                          ? sheetChecks.lines
                          : sheetChecks.sheetClosedLines;
                        return lines.length > 0 ? (
                          <div className="app-modules-checks">
                            {lines.map((line) => (
                              <p key={line}>{line}</p>
                            ))}
                          </div>
                        ) : null;
                      })()}

                    {renderActions(selectedItem, 'sheet')}
                    {renderReviewPanel(selectedItem.name)}
                    {renderSetupFeedback(selectedItem.name)}
                  </div>
                )}
              </BottomSheet>
              {selectedItem === null && renderSetupFeedback()}
            </>
          ) : (
            <>
              <div
                ref={tableScrollRef}
                className="module-scroll"
                data-scroll-x
                tabIndex={0}
                role="region"
                aria-label={m('mod.list')}
              >
                <table className="module-table">
                  <thead>
                    <tr>
                      <th scope="col" className="app-modules-cell-title">
                        {m('mod.col.name')}
                      </th>
                      <th scope="col" className="app-modules-cell-status">
                        {copy.moduleStatusColumn}
                      </th>
                      <th scope="col">{m('mod.col.items')}</th>
                      {!readOnly && <th scope="col">{m('mod.col.checks')}</th>}
                      {!readOnly && (
                        <th scope="col" className="app-modules-cell-actions">
                          {copy.moduleActionsColumn}
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredItems.map((item) => {
                      const checkInfo = !readOnly
                        ? formatCheckTexts(checks[item.name], m, copy)
                        : null;
                      const displayLines = checkInfo
                        ? item.enabled
                          ? checkInfo.lines
                          : checkInfo.tableLines
                        : [];
                      return (
                        <tr
                          key={item.name}
                          data-focus-key={`app-module-${item.name}`}
                          onFocus={() => {
                            focusedModuleRef.current = item.name;
                          }}
                        >
                          <th scope="row" className="app-modules-cell-title module-identifier">
                            {item.name}
                          </th>
                          <td className="app-modules-cell-status">
                            <span
                              className="app-modules-status"
                              data-enabled={item.enabled ? 'true' : 'false'}
                            >
                              {item.enabled ? copy.active : copy.inactive}
                            </span>
                          </td>
                          <td>
                            {item.enabled
                              ? m('mod.cnt.sum', {
                                  screens: item.screens.length,
                                  topics: item.help_topics.length,
                                  tools: item.tools.length,
                                })
                              : m('mod.cnt.closed')}
                          </td>
                          {!readOnly && (
                            <td>
                              <div className="app-modules-checks">
                                {displayLines.map((line) => (
                                  <p key={line}>{line}</p>
                                ))}
                              </div>
                            </td>
                          )}
                          {!readOnly && (
                            <td className="app-modules-cell-actions">
                              {renderActions(item, 'table')}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {renderReviewPanel()}
              {renderSetupFeedback()}
            </>
          )}
        </>
      )}

      {activeTour && setupResult?.module === activeTour.module && (
        <ActiveModuleTour
          key={activeTour.key}
          definition={activeTour.definition}
          store={tourStore}
          footerHost={setupFooterHost}
        />
      )}
    </ModuleFrame>
  );
}
