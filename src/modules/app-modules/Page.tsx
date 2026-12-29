import { Alert } from 'antd';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';

import { ApiError } from '@/api';
import { BottomSheet, Button, Checkbox, Select } from '@/components/controls';
import { useDisplayNames } from '@/shell/display-names';
import type { TourDefinition } from '@/shell/tour/model';
import { createMemoryTourStore, type TourStore } from '@/shell/tour/store';
import { TourPanel, TourRestartButton } from '@/shell/tour/TourPanel';
import { useTour } from '@/shell/tour/useTour';

import { useModule } from '../context';
import { failureKind, type FailureKind } from '../data';
import { ModuleFrame } from '../shared';
import './app-modules.css';
import { useAppModulesCopy } from './messages';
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
  | { kind: 'enable' | 'disable'; module: string }
  | {
      kind: 'remove';
      module: string;
      preview:
        | { phase: 'loading' }
        | { phase: 'ready'; data: ModuleRemovalPreview }
        | { phase: 'failed'; error: FailureKind };
    };

const COMPACT_MEDIA = '(max-width: 767px), (max-height: 499px)';
const ASSISTANT_ROLES = ['Tenant Admin Assistant', 'Reseller Assistant'];
const ADMIN_ROLES = ['Tenant Admin', 'Reseller Admin', 'System Manager'];

function useCompactLayout(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mql = window.matchMedia(COMPACT_MEDIA);
      mql.addEventListener('change', cb);
      return () => mql.removeEventListener('change', cb);
    },
    () => window.matchMedia(COMPACT_MEDIA).matches,
    () => false,
  );
}

function isReadOnly(roles: readonly string[] | undefined): boolean {
  return Boolean(
    roles &&
    roles.some((r) => ASSISTANT_ROLES.includes(r)) &&
    !roles.some((r) => ADMIN_ROLES.includes(r)),
  );
}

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
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    if (
      wasOpenRef.current &&
      !tour.open &&
      footerHost &&
      (!document.activeElement || document.activeElement === document.body)
    ) {
      wrapRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
    }
    wasOpenRef.current = tour.open;
  }, [tour.open, footerHost]);

  return (
    <>
      {!tour.open &&
        footerHost &&
        createPortal(
          <div ref={wrapRef} className="am-act">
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
  copy: ReturnType<typeof useAppModulesCopy>,
  closedReason?: ListedModule['closedReason'],
) {
  const { mod } = copy;
  const marketBlocked = Boolean(closedReason && closedReason !== 'closed_by_site');
  if (!check || check.phase === 'loading') {
    const loading = marketBlocked ? [mod.mktDeny, mod.chkLoad] : [mod.chkLoad];
    return {
      lines: loading,
      tableLines: loading,
      sheetClosedLines: loading,
      canEnable: false,
      blockReason: marketBlocked ? mod.mktDeny : (null as string | null),
    };
  }
  if (check.phase === 'forbidden' || check.phase === 'failed') {
    const reason = marketBlocked
      ? mod.mktDeny
      : check.phase === 'forbidden'
        ? copy.forbidden
        : mod.chkErr;
    return {
      lines: [reason],
      tableLines: [marketBlocked ? mod.mktDeny : copy.statusUnknown],
      sheetClosedLines: marketBlocked ? [mod.mktDeny] : ([] as string[]),
      canEnable: false,
      blockReason: reason,
    };
  }
  const { install, approval } = check;
  const installLine = install.compatible
    ? mod.chkComp(install.core_version, install.supported_range ?? install.core_version)
    : (install.message ??
      (install.supported_range
        ? mod.chkIncomp(install.supported_range, install.core_version)
        : mod.chkNoRange));
  const approvalLine = approval.approved
    ? approval.version
      ? mod.chkApp(approval.version)
      : mod.chkAppOpen
    : (approval.message ?? mod.chkUnapp(approval.version ?? '-'));

  const reasons: string[] = [];
  if (marketBlocked) reasons.push(mod.mktDeny);
  if (!install.compatible) reasons.push(installLine);
  if (!approval.approved) reasons.push(approvalLine);
  const concise = [
    ...(marketBlocked ? [mod.mktDeny] : []),
    install.compatible ? installLine : mod.coreIncomp,
    approval.approved ? approvalLine : mod.verUnapp,
  ];
  return {
    lines: [...(marketBlocked ? [mod.mktDeny] : []), installLine, approvalLine],
    tableLines: concise,
    sheetClosedLines: concise,
    canEnable: !marketBlocked && install.compatible && approval.approved,
    blockReason: reasons.length > 0 ? reasons.join(' ') : null,
  };
}

export default function AppModulesPage() {
  const env = useModule();
  const copy = useAppModulesCopy();
  const { mod } = copy;
  const names = useDisplayNames();
  const compact = useCompactLayout();
  const knownRoles = env?.profile?.roles;
  const getProfile = env?.client?.getProfile;
  const filterId = useId();
  const idPrefix = useId();

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [attempt, setAttempt] = useState(0);
  const loadClient = env?.client?.appModules;
  const requestKey = `${attempt}:${knownRoles ? (isReadOnly(knownRoles) ? 'ro' : 'rw') : 'auto'}`;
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
        if (!signal?.aborted) {
          setChecks((prev) => ({ ...prev, [moduleName]: { phase: 'ready', install, approval } }));
        }
      } catch (error) {
        if (!signal?.aborted) {
          const phase =
            error instanceof ApiError && error.kind === 'forbidden' ? 'forbidden' : 'failed';
          setChecks((prev) => ({ ...prev, [moduleName]: { phase } }));
        }
      }
    },
    [],
  );

  const assembleModules = useCallback(async (client: AppModulesClient, signal?: AbortSignal) => {
    const manifest = await client.getManifest(signal ? { signal } : {});
    const byName = new Map<string, ListedModule>();
    for (const app of manifest.apps) {
      const entry: ListedModule = { ...app, enabled: true };
      byName.set(app.name, entry);
      knownModulesRef.current.set(app.name, entry);
    }
    for (const closed of manifest.closed_apps) {
      if (byName.has(closed.name)) continue;
      const prev = knownModulesRef.current.get(closed.name);
      const entry: ListedModule = {
        name: closed.name,
        enabled: false,
        closedReason: closed.reason,
        screens: prev?.screens ?? [],
        help_topics: prev?.help_topics ?? [],
        tools: prev?.tools ?? [],
      };
      byName.set(closed.name, entry);
      knownModulesRef.current.set(closed.name, entry);
    }
    return [...byName.values()].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  }, []);

  useEffect(() => {
    if (!loadClient) return undefined;
    const ctrl = new AbortController();
    const rolesPromise = knownRoles
      ? Promise.resolve(knownRoles)
      : getProfile
        ? getProfile({ signal: ctrl.signal }).then(extractRoles, () => undefined)
        : Promise.resolve(undefined);

    Promise.all([loadClient(), rolesPromise])
      .then(async ([client, resolvedRoles]) => {
        if (ctrl.signal.aborted) return;
        const userReadOnly = isReadOnly(resolvedRoles);
        const items = await assembleModules(client, ctrl.signal);
        if (ctrl.signal.aborted) return;
        setLoaded({
          key: requestKey,
          loadClient,
          state: { phase: 'ready', client, items, readOnly: userReadOnly },
        });
        if (!userReadOnly) {
          for (const item of items) void loadModuleCheck(client, item.name, ctrl.signal);
        }
      })
      .catch((error: unknown) => {
        if (!ctrl.signal.aborted) {
          setLoaded({
            key: requestKey,
            loadClient,
            state: { phase: 'failed', error: failureKind(error) },
          });
        }
      });
    return () => ctrl.abort();
  }, [loadClient, knownRoles, getProfile, requestKey, assembleModules, loadModuleCheck]);

  const reviewKey = review ? `${review.kind}:${review.module}` : null;
  useLayoutEffect(() => {
    if (reviewKey) reviewHeadingRef.current?.focus();
  }, [reviewKey]);

  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth > 767 && window.innerHeight > 499) setSelectedName(null);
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
    } else if (prevCompact && !compact) {
      const modName = lastCompactModuleRef.current ?? focusedModuleRef.current;
      if (modName) {
        const first = wideActionsRef.current
          .get(modName)
          ?.querySelector<HTMLButtonElement>('button:not(:disabled)');
        (first ?? tableScrollRef.current)?.focus();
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
    container?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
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
        const first = wideActionsRef.current
          .get(closingModule)
          ?.querySelector<HTMLButtonElement>('button:not(:disabled)');
        (first ?? tableScrollRef.current)?.focus();
      }
    },
    [compact, selectedName],
  );

  const clearSetup = () => {
    setNotice(null);
    setSetupResult(null);
    setActiveTour(null);
    setRemovalAck(false);
    setRemovalStatus(null);
  };

  const openConfirm = (kind: 'enable' | 'disable', moduleName: string, opener: HTMLElement) => {
    reviewOpenerRef.current = opener;
    clearSetup();
    setReview({ kind, module: moduleName });
  };

  const openRemovalPreview = (moduleName: string, opener: HTMLElement) => {
    if (clientState.phase !== 'ready') return;
    const { client } = clientState;
    reviewOpenerRef.current = opener;
    clearSetup();
    setReview({ kind: 'remove', module: moduleName, preview: { phase: 'loading' } });
    client
      .previewRemoval(moduleName)
      .then((data) => {
        setReview((cur) =>
          cur?.kind === 'remove' && cur.module === moduleName
            ? { kind: 'remove', module: moduleName, preview: { phase: 'ready', data } }
            : cur,
        );
      })
      .catch((error: unknown) => {
        setReview((cur) =>
          cur?.kind === 'remove' && cur.module === moduleName
            ? {
                kind: 'remove',
                module: moduleName,
                preview: { phase: 'failed', error: failureKind(error) },
              }
            : cur,
        );
      });
  };

  const confirmStateChange = async (moduleName: string, nextEnabled: boolean) => {
    if (clientState.phase !== 'ready' || stateBusy) return;
    const { client } = clientState;
    const surface: 'table' | 'sheet' = compact ? 'sheet' : 'table';
    setStateBusy(moduleName);
    setNotice(null);
    setSetupResult(null);
    setActiveTour(null);
    try {
      await client.setState(moduleName, nextEnabled);
      const nextItems = await assembleModules(client);
      setLoaded({
        key: requestKey,
        loadClient,
        state: { phase: 'ready', client, items: nextItems, readOnly },
      });
      if (!readOnly) void loadModuleCheck(client, moduleName);
      setReview(null);
      pendingFocusRef.current = { surface, module: moduleName, kind: 'action' };
      env?.refreshNavigation?.();
      setNotice({
        kind: 'success',
        text: nextEnabled ? mod.okOn(moduleName) : mod.okOff(moduleName),
      });
    } catch (error) {
      pendingFocusRef.current = { surface, module: moduleName, kind: 'confirm' };
      setNotice({ kind: 'error', text: copy[failureKind(error, true)] });
    } finally {
      setStateBusy(null);
    }
  };

  const runSetupFor = async (item: ListedModule) => {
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
      const tourDef = moduleTourFor(item, mod.tour);
      if (tourDef) {
        if (!compact)
          pendingFocusRef.current = { surface: 'table', module: item.name, kind: 'action' };
        closeReview(false);
        setSelectedName(null);
        lastCompactModuleRef.current = null;
        tourRunCounterRef.current += 1;
        setActiveTour({ key: tourRunCounterRef.current, module: item.name, definition: tourDef });
      } else {
        pendingFocusRef.current = { surface, module: item.name, kind: 'action' };
      }
    } catch (error) {
      pendingFocusRef.current = { surface, module: item.name, kind: 'action' };
      setNotice({ kind: 'error', text: copy[failureKind(error, true)] });
    } finally {
      stopRealtime?.();
      setSetupBusy(null);
      setSetupProgress(null);
    }
  };

  const items = clientState.phase === 'ready' ? clientState.items : EMPTY_ITEMS;
  const filteredItems = useMemo(
    () =>
      items.filter((item) =>
        statusFilter === 'all' ? true : statusFilter === 'enabled' ? item.enabled : !item.enabled,
      ),
    [items, statusFilter],
  );
  const activeSheetName = compact ? (selectedName ?? review?.module ?? null) : null;
  const selectedItem = activeSheetName
    ? (items.find((item) => item.name === activeSheetName) ?? null)
    : null;
  const tourStore =
    (clientState.phase === 'ready' && clientState.client.tourStore) || fallbackTourStore;

  const renderActions = (item: ListedModule, surface: 'table' | 'sheet') => {
    if (readOnly) return null;
    const check = checks[item.name];
    const { canEnable, blockReason } = formatCheckTexts(check, copy, item.closedReason);
    const reasonId = `${idPrefix}-reason-${surface}-${item.name}`;
    const isChanging = stateBusy === item.name;
    const isRunningSetup = setupBusy === item.name;
    const retryBtn =
      check?.phase === 'failed' && clientState.phase === 'ready' ? (
        <Button onClick={() => void loadModuleCheck(clientState.client, item.name)}>
          {copy.retry}
        </Button>
      ) : null;

    return (
      <div
        className="am-act"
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
              {isRunningSetup ? copy.processing : mod.actSetup}
            </Button>
            <Button
              disabled={isChanging || isRunningSetup}
              onClick={(e) => openConfirm('disable', item.name, e.currentTarget)}
            >
              {mod.actOff}
            </Button>
            {retryBtn}
          </>
        ) : (
          <div className="am-en">
            <Button
              type="primary"
              disabled={!canEnable || isChanging}
              aria-describedby={blockReason ? reasonId : undefined}
              onClick={(e) => openConfirm('enable', item.name, e.currentTarget)}
            >
              {mod.actOn}
            </Button>
            {blockReason && (
              <p id={reasonId} className="am-why">
                {blockReason}
              </p>
            )}
            {retryBtn}
          </div>
        )}
        <Button
          danger
          disabled={isChanging || isRunningSetup}
          onClick={(e) => openRemovalPreview(item.name, e.currentTarget)}
        >
          {mod.remove}
        </Button>
      </div>
    );
  };

  const renderReviewPanel = (forModule?: string) => {
    const cur = review;
    if (!cur || (forModule !== undefined && cur.module !== forModule)) return null;
    const modName = cur.module;
    const headingId = `${idPrefix}-review-${cur.kind}-${modName}`;
    const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
      if (e.key === 'Escape' && !compact) {
        e.preventDefault();
        e.stopPropagation();
        closeReview(true);
      }
    };

    if (cur.kind !== 'remove') {
      const enabling = cur.kind === 'enable';
      const reviewItem = items.find((i) => i.name === modName);
      const checkInfo = enabling
        ? formatCheckTexts(checks[modName], copy, reviewItem?.closedReason)
        : null;
      const saving = stateBusy === modName;
      return (
        <section
          className="am-card"
          role="region"
          aria-labelledby={headingId}
          onKeyDown={onKeyDown}
        >
          <h2 id={headingId} ref={reviewHeadingRef} tabIndex={-1}>
            {enabling ? mod.cfmOnTitle(modName) : mod.cfmOffTitle(modName)}
          </h2>
          {checkInfo && (
            <div className="am-chk">
              {checkInfo.lines.map((line) => (
                <p key={line}>{line}</p>
              ))}
            </div>
          )}
          <p>{enabling ? mod.cfmOnBody(modName) : mod.cfmOffBody(modName)}</p>
          <div className="am-act">
            <Button
              ref={confirmSubmitRef}
              type="primary"
              loading={saving}
              aria-busy={saving}
              disabled={saving || Boolean(checkInfo && !checkInfo.canEnable)}
              onClick={() => void confirmStateChange(modName, enabling)}
            >
              {saving ? copy.processing : enabling ? mod.cfmOnAct : mod.cfmOffAct}
            </Button>
            <Button disabled={saving} onClick={() => closeReview(true)}>
              {copy.formCancel}
            </Button>
          </div>
        </section>
      );
    }

    const { preview } = cur;
    return (
      <section className="am-card" role="region" aria-labelledby={headingId} onKeyDown={onKeyDown}>
        <h2 id={headingId} ref={reviewHeadingRef} tabIndex={-1}>
          {mod.rmTitle(modName)}
        </h2>
        {preview.phase === 'loading' ? (
          <p role="status">{mod.rmLoading}</p>
        ) : preview.phase === 'failed' ? (
          <>
            <Alert role="alert" type="error" message={copy[preview.error]} />
            <div className="am-act">
              <Button
                onClick={(e) =>
                  openRemovalPreview(modName, reviewOpenerRef.current ?? e.currentTarget)
                }
              >
                {copy.retry}
              </Button>
              <Button onClick={() => closeReview(true)}>{copy.formCancel}</Button>
            </div>
          </>
        ) : (
          <>
            <p>{mod.rmSum(preview.data.doctype_count, preview.data.record_count)}</p>
            <p>{mod.rmRo}</p>
            {preview.data.doctypes.length === 0 ? (
              <p>{mod.rmEmpty}</p>
            ) : (
              <div
                className="module-scroll"
                data-scroll-x
                tabIndex={0}
                role="region"
                aria-label={copy.doctype}
              >
                <table className="am-dt">
                  <thead>
                    <tr>
                      <th scope="col">{copy.doctype}</th>
                      <th scope="col">{mod.colCount}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.data.doctypes.map((row) => (
                      <tr key={row.doctype}>
                        <td>{names.doctype(row.doctype)}</td>
                        <td>{row.records}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <Checkbox
              checked={removalAck}
              onChange={(e) => {
                setRemovalAck(e.target.checked);
                setRemovalStatus(null);
              }}
            >
              {mod.rmAck}
            </Checkbox>
            <div className="am-act">
              <Button danger disabled={!removalAck} onClick={() => setRemovalStatus(mod.rmNc)}>
                {mod.rmAct}
              </Button>
              <Button onClick={() => closeReview(true)}>{copy.formCancel}</Button>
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
      <div className="am-card">
        {showProgress && (
          <div
            role="progressbar"
            aria-label={mod.setProg}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={setupProgress}
            className="am-prog"
          >
            <div style={{ inlineSize: `${setupProgress}%` }} />
          </div>
        )}
        {showResult && (
          <>
            <div className="am-res" role="status">
              <h2>{mod.setTitle(setupResult.module)}</h2>
              {setupResult.steps.length === 0 ? (
                <p>{mod.setEmpty}</p>
              ) : (
                <ul className="module-records">
                  {setupResult.steps.map((step) => (
                    <li key={step.id}>
                      {step.status === 'ran' ? mod.setRan(step.id) : mod.setSkip(step.id)}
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

  const formatContents = (item: ListedModule) =>
    item.enabled
      ? mod.cntSum(item.screens.length, item.help_topics.length, item.tools.length)
      : mod.cntClosed;

  return (
    <ModuleFrame title={mod.title}>
      <p>{mod.intro}</p>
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
        <p>{mod.empty}</p>
      ) : (
        <>
          <div className="module-actions">
            <label htmlFor={filterId} className="am-lbl">
              {mod.fltLabel}
            </label>
            <Select<StatusFilter>
              id={filterId}
              className="am-sel"
              value={statusFilter}
              onChange={setStatusFilter}
              options={[
                { value: 'all', label: mod.fltAll },
                { value: 'enabled', label: copy.active },
                { value: 'disabled', label: copy.inactive },
              ]}
            />
          </div>

          {filteredItems.length === 0 ? (
            <p>{mod.emptyFlt}</p>
          ) : compact ? (
            <>
              <ul className="am-list" aria-label={mod.list}>
                {filteredItems.map((item) => (
                  <li key={item.name}>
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
                      onClick={(e) => {
                        activeSheetOpenerRef.current = e.currentTarget;
                        lastCompactModuleRef.current = item.name;
                        setSelectedName(item.name);
                        if (review && review.module !== item.name) closeReview(false);
                      }}
                    >
                      <span className="am-name">{item.name}</span>{' '}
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
                  <div className="am-sheet">
                    {noticeAlert}
                    <dl className="am-meta">
                      <div>
                        <dt>{mod.colStatus}</dt>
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
                        <dt>{mod.colItems}</dt>
                        <dd>{formatContents(selectedItem)}</dd>
                      </div>
                    </dl>

                    {!readOnly &&
                      (() => {
                        const info = formatCheckTexts(
                          checks[selectedItem.name],
                          copy,
                          selectedItem.closedReason,
                        );
                        const lines = selectedItem.enabled ? info.lines : info.sheetClosedLines;
                        return lines.length > 0 ? (
                          <div className="am-chk">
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
                aria-label={mod.list}
              >
                <table className="module-table">
                  <thead>
                    <tr>
                      <th scope="col" className="am-c-title">
                        {mod.colName}
                      </th>
                      <th scope="col" className="am-c-status">
                        {mod.colStatus}
                      </th>
                      <th scope="col">{mod.colItems}</th>
                      {!readOnly && <th scope="col">{mod.colChecks}</th>}
                      {!readOnly && (
                        <th scope="col" className="am-c-act">
                          {mod.colAction}
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredItems.map((item) => {
                      const info = !readOnly
                        ? formatCheckTexts(checks[item.name], copy, item.closedReason)
                        : null;
                      const lines = info ? (item.enabled ? info.lines : info.tableLines) : [];
                      return (
                        <tr
                          key={item.name}
                          data-focus-key={`app-module-${item.name}`}
                          onFocus={() => {
                            focusedModuleRef.current = item.name;
                          }}
                        >
                          <th scope="row" className="am-c-title module-identifier">
                            {item.name}
                          </th>
                          <td className="am-c-status">
                            <span
                              className="app-modules-status"
                              data-enabled={item.enabled ? 'true' : 'false'}
                            >
                              {item.enabled ? copy.active : copy.inactive}
                            </span>
                          </td>
                          <td>{formatContents(item)}</td>
                          {!readOnly && (
                            <td>
                              <div className="am-chk">
                                {lines.map((line) => (
                                  <p key={line}>{line}</p>
                                ))}
                              </div>
                            </td>
                          )}
                          {!readOnly && (
                            <td className="am-c-act">{renderActions(item, 'table')}</td>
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
