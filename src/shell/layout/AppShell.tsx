import { List, Moon, Question, Sparkle, WarningCircle, X } from '@phosphor-icons/react';
import { Button, theme } from 'antd';
import type { CSSProperties, ReactNode } from 'react';
import {
  lazy,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useLocation } from 'react-router-dom';

import { isReducedDataActive } from '@/adaptive/reduced-data';
import { isDemoEnabled, isDemoPath } from '@/app/demo-mode';
import { useLanguage, useTenantTerms, useMessage } from '@/app/locale';
import { ThemeModeContext } from '@/app/theme-mode';
import { readableTextOn } from '@/design';
import { BILLING_ACCESS, OPERATOR_ACCESS, RESELLER_LINK_DOCTYPE } from '@/modules';

import { type ShellAccess, ShellAccessContext } from '../access';
import { type DisplayNames, DisplayNamesContext } from '../display-names';
import {
  ASSIST_PANEL_ID,
  AssistPanel,
  type AssistPanelApi,
  AssistPanelContext,
  type AssistPanelMode,
} from '../assist';
import { FocusDimProvider } from '../focus-dim';
import { isOperatorPath, operatorNav, useOperatorAccess } from '../operator-mode';
import { OperatorBanner } from '../OperatorBanner';
import { refreshTarget, type HelpApi, type HelpTarget } from '../help/context';
import { HelpContext, readSelfHelp, writeSelfHelp } from '../help/context';
import { HelpBoundary } from '../help/HelpBoundary';
import { HelpMarker } from '../help/HelpMarker';
import { isDarkColor } from '../focus-dim/isDarkColor';
import { WorkspaceIdentity } from '../header/WorkspaceIdentity';
import type { QuickAction } from '../nav';
import {
  buildShellNav,
  displayNamesFrom,
  navFromSidebars,
  permittedNav,
  quickActionsFrom,
  requiredDocTypes,
  routeNav,
} from '../nav';
import type { ShellProduct } from '../products';
import type { NavEntry, NavGroup } from '../sampleData';
import {
  sampleAgents,
  sampleCredit,
  sampleNav,
  samplePrompts,
  sampleWorkspaces,
} from '../sampleData';
import type { ProductsPlace, SidebarVariant } from '../sidebar/Sidebar';
import { Sidebar } from '../sidebar/Sidebar';
import { OfflineNotice, UnreadNotifications } from '../status';
import type { CommandMode } from '../sidebar/CommandBox';
import { assistDockMinWidth, helpDockQuery, shellCssVars } from '../tokens';
import type { AccountKind, ShellCredit, ShellWorkspaceData } from '../view-data';
import { useViewData } from '../view-data';
import { BottomBar } from './BottomBar';
import { type FocusSnapshot, restoreFocus, snapshotFocus } from './focusContinuity';
import { useCompactLayout, useMedia } from './useMedia';
import { useVirtualKeyboard } from './useVirtualKeyboard';

const STORAGE_KEY = 'atonota.shell.sidebar';

// G-137: the help panel is not in the initial load. Its code downloads when the tab first opens.
// Hovering or focusing the tab starts the download early.
const loadHelpPanel = () => import('../help/HelpPanel');
// `React.lazy` caches a failed download. So every new attempt builds a new component.
const lazyHelpPanel = () => lazy(() => loadHelpPanel().then((m) => ({ default: m.HelpPanel })));
const preloadHelpPanel = () => {
  // Reduced-data mode (CW-P25): no early download; the code comes only when the tab opens.
  if (isReducedDataActive()) return;
  // The preload may fail. The error is swallowed here; it is retried when the user presses the tab.
  loadHelpPanel().catch(() => undefined);
};

/**
 * An empty, hidden placeholder stands in until the panel code arrives.
 * So the tab's `aria-controls` reference always points to an existing element.
 */
const helpPlaceholder = <aside id="shell-help" className="shell-help" hidden />;

function readVariant(): SidebarVariant {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'rail' ? 'rail' : 'solid';
  } catch {
    return 'solid';
  }
}

function writeVariant(v: SidebarVariant) {
  try {
    window.localStorage.setItem(STORAGE_KEY, v);
  } catch {
    // The browser does not allow storage. The preference lasts only for this session.
  }
}

/** Shell CSS variables come from antd tokens and the source file. */
function useThemeVars(): CSSProperties {
  const { token } = theme.useToken();
  const dark = isDarkColor(token.colorBgLayout);
  return {
    ...shellCssVars(),
    '--shell-bg': token.colorBgLayout,
    '--shell-bg-c': token.colorBgContainer,
    '--shell-bg-el': token.colorBgElevated,
    '--shell-bg-e': token.colorFillQuaternary,
    '--shell-ghost': token.colorFillTertiary,
    '--shell-bd': token.colorBorderSecondary,
    '--shell-tx': token.colorText,
    '--shell-tx2': token.colorTextSecondary,
    '--shell-tx3': token.colorTextTertiary,
    '--shell-pri': token.colorPrimary,
    '--shell-pri-fg': readableTextOn(token.colorPrimary),
    '--shell-focus': token.colorLink,
    '--shell-ok': token.colorSuccess,
    '--shell-warn': token.colorWarning,
    '--shell-err': token.colorError,
    '--shell-err-bg': token.colorErrorBg,
    '--shell-test-bg': token.colorWarningBg,
    '--shell-live-bg': token.colorSuccessBg,
    '--shell-mono': token.fontFamilyCode,
    '--shell-shadow': token.boxShadowSecondary,
    '--shell-foot': dark ? 'var(--shell-foot-dark)' : 'var(--shell-foot-light)',
    '--shell-foot-tx': dark ? token.colorText : token.colorBgContainer,
    '--shell-tint': dark ? 'var(--shell-tint-dark)' : 'var(--shell-tint-light)',
    colorScheme: dark ? 'dark' : 'light',
  } as CSSProperties;
}

/** Demo pages exist only in the e2e build. The condition is fixed at build time. */
const DEMO_ENABLED = isDemoEnabled(import.meta.env.MODE);

const NO_PRODUCTS: readonly ShellProduct[] = [];
/** Milliseconds. The administration group waits for the products no longer than this. */
const PRODUCTS_WAIT = 500;

interface ProductsState {
  /** The connection the answer came from. */
  from: unknown;
  /** `null` until the server answers. */
  items: ShellProduct[] | null;
  /** No answer yet and the last request failed. */
  failed: boolean;
  /** The user asked again after a failure. */
  retrying?: boolean;
  /**
   * The administration group was drawn before the products. The products then go to the end of the
   * menu, so no link moves under the pointer. The place does not change until the next page load.
   */
  last: boolean;
}

/**
 * Menu data. The live menu comes from the route registry and the server's sidebar data.
 * Sample groups and sample agents appear only on the demo page (`/_demo/...`).
 * The server has no data for the agent list; the agent section is hidden in the live menu.
 */
function useShellNav(): {
  access: ShellAccess;
  accountKindFailed: boolean;
  nav: NavEntry[];
  products: readonly ShellProduct[];
  productsPlace: ProductsPlace;
  productsFailed: false | 'failed' | 'loading';
  retryProducts: () => void;
  agents: typeof sampleAgents;
  quickActions: QuickAction[];
  displayNames: DisplayNames;
  demo: boolean;
  operatorMode: boolean;
} {
  const viewData = useViewData();
  const navigation = viewData?.navigation;
  const language = useLanguage();
  const terms = useTenantTerms();
  const { pathname } = useLocation();
  const demo = DEMO_ENABLED && isDemoPath(pathname);
  const [groups, setGroups] = useState<NavGroup[]>([]);
  // Names of the record types outside the menu. `null` until the menu data arrives.
  const [typeNames, setTypeNames] = useState<Readonly<Record<string, string>> | null>(null);
  const [roleNames, setRoleNames] = useState<Readonly<Record<string, string>>>({});
  // DocType names the server allows reading (G-94). The set is empty until the response arrives.
  // With an empty set, pages that need permission do not appear in the menu.
  const [probed, setProbed] = useState<ReadonlySet<string>>(() => new Set());
  // The page gate waits for the response. The connection the response came from is stored.
  // If there is no connection or permission endpoint, the gate does not wait and decides with an empty set.
  const [probedFrom, setProbedFrom] = useState<unknown>(null);
  // The connection whose last permission check failed (CW-P63). The home page shows a retry instead of a guess.
  const [probeFailedFrom, setProbeFailedFrom] = useState<unknown>(null);
  // Is this a reseller account (AJA-945)? The decision comes from the customer list endpoint. The response source is stored too.
  // If the endpoint returns another error, the account is not treated as a reseller. The shell shows an error note instead.
  const [accountKind, setAccountKind] = useState<{
    from: unknown;
    kind: AccountKind | 'failed';
  } | null>(null);
  // CW-P34: Press's answer about the billing permission and the connection it came from.
  const [billingAccess, setBillingAccess] = useState<{
    from: unknown;
    allowed: boolean | 'failed';
  } | null>(null);
  // G-94: the menu is fetched again when the user comes back to the tab.
  // Example: the user activates an app in the store tab, or an admin changes the role. The menu follows the new data.
  const [refresh, setRefresh] = useState(0);
  const refreshNav = useCallback(() => setRefresh((n) => n + 1), []);
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') setRefresh((n) => n + 1);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);
  // The server writes the group names in the profile language. The profile code changes only after
  // the save succeeds, so the menu is never asked for too early. The first code is not a change:
  // the menu was already asked for in that language.
  const profileLanguage = viewData?.profileLanguageCode;
  const [menuLanguage, setMenuLanguage] = useState(profileLanguage);
  const [menuRefresh, setMenuRefresh] = useState(0);
  if (profileLanguage !== undefined && profileLanguage !== menuLanguage) {
    setMenuLanguage(profileLanguage);
    if (menuLanguage !== undefined) setMenuRefresh((n) => n + 1);
  }
  useEffect(() => {
    if (!navigation) return undefined;
    const ctrl = new AbortController();
    // A failed refetch keeps the old menu. Example: the user comes back to the tab while the network is down.
    // The next return to the tab fetches again.
    let names: Readonly<Record<string, string>> | null = {};
    let roles: Readonly<Record<string, string>> = {};
    navigation
      .loadSidebars(ctrl.signal, (sent, sentRoles = {}) => {
        names = sent;
        roles = sentRoles;
      })
      .then(
        (sidebars) => {
          if (ctrl.signal.aborted) return;
          setGroups(navFromSidebars(sidebars));
          setTypeNames(names);
          setRoleNames(roles);
        },
        () => undefined,
      );
    return () => ctrl.abort();
  }, [navigation, refresh, menuRefresh]);
  useEffect(() => {
    if (!navigation) return undefined;
    const ctrl = new AbortController();
    navigation.loadReadable?.(requiredDocTypes, ctrl.signal).then(
      (readable) => {
        if (ctrl.signal.aborted) return;
        setProbed(readable);
        setProbedFrom(navigation);
        setProbeFailedFrom(null);
      },
      // If permission data does not arrive, the set stays as it is: empty on first load, the old set on a refetch.
      // With an empty set the menu hides pages that need permission.
      () => {
        if (ctrl.signal.aborted) return;
        setProbedFrom(navigation);
        setProbeFailedFrom(navigation);
      },
    );
    navigation.loadAccountKind?.(ctrl.signal).then(
      (kind) => {
        if (!ctrl.signal.aborted) setAccountKind({ from: navigation, kind });
      },
      // A failed refetch keeps the account type this connection already gave.
      () => {
        if (ctrl.signal.aborted) return;
        setAccountKind((known) =>
          known?.from === navigation && known.kind !== 'failed'
            ? known
            : { from: navigation, kind: 'failed' },
        );
      },
    );
    navigation.loadBillingAccess?.(ctrl.signal).then(
      (allowed) => {
        if (!ctrl.signal.aborted) setBillingAccess({ from: navigation, allowed });
      },
      // Without an answer the invoices page stays hidden. A failed refetch keeps the known answer.
      () => {
        if (ctrl.signal.aborted) return;
        setBillingAccess((known) =>
          known?.from === navigation && known.allowed !== 'failed'
            ? known
            : { from: navigation, allowed: 'failed' },
        );
      },
    );
    return () => ctrl.abort();
  }, [navigation, refresh]);
  const operator = useOperatorAccess(navigation, refresh);
  const waiting = operator === 'pending' && isOperatorPath(pathname);
  const operatorMode = operator === true && isOperatorPath(pathname);
  const billingAllowed =
    !!navigation && billingAccess?.from === navigation && billingAccess.allowed === true;
  // The products come on their own request. The page gate and the page do not wait for it.
  // The answer is stored with its connection, so another account never sees it.
  const [products, setProducts] = useState<ProductsState | null>(null);
  const [productsTry, setProductsTry] = useState(0);
  useEffect(() => {
    if (!navigation?.loadProducts) return undefined;
    const ctrl = new AbortController();
    const settle = (items: ShellProduct[] | null) =>
      setProducts((known) => {
        const old = known?.from === navigation ? known : null;
        // A failed refetch keeps the old group, like the menu.
        if (!items && old?.items) return old;
        return { from: navigation, items, failed: !items, last: old?.last ?? !items?.length };
      });
    // The administration group waits this long for the products. Later products go below it.
    const timer = window.setTimeout(
      () =>
        setProducts((known) =>
          known?.from === navigation
            ? known
            : { from: navigation, items: null, failed: false, last: true },
        ),
      PRODUCTS_WAIT,
    );
    navigation.loadProducts(ctrl.signal).then(
      (items) => {
        window.clearTimeout(timer);
        if (!ctrl.signal.aborted) settle(items);
      },
      () => {
        window.clearTimeout(timer);
        if (!ctrl.signal.aborted) settle(null);
      },
    );
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [navigation, refresh, productsTry]);
  const retryProducts = useCallback(() => {
    setProducts((known) => known && { ...known, retrying: true });
    setProductsTry((n) => n + 1);
  }, []);
  const known = !demo && !operatorMode && products?.from === navigation ? products : null;
  const productItems =
    demo || operatorMode || !navigation?.loadProducts ? NO_PRODUCTS : (known?.items ?? null);
  const kind = navigation && accountKind?.from === navigation ? accountKind.kind : null;
  // The server's sidebar groups have passed Frappe's permission filter (`resolve_sidebar`).
  // DocTypes in a group are therefore treated as readable. Module pages are probed via the definition endpoint.
  // For a reseller account the link type is treated as readable. The menu and page gate use this name with one rule.
  const readable = useMemo(
    () =>
      new Set([
        ...probed,
        ...groups.flatMap((g) => g.children.flatMap((c) => c.requires ?? [])),
        ...(kind === 'reseller' ? [RESELLER_LINK_DOCTYPE] : []),
        ...(billingAllowed ? [BILLING_ACCESS] : []),
        ...(operator === true ? [OPERATOR_ACCESS] : []),
      ]),
    [probed, groups, kind, billingAllowed, operator],
  );
  const permittedGroups = useMemo(
    () => permittedNav(groups, readable).filter((e): e is NavGroup => e.kind === 'group'),
    [groups, readable],
  );
  const nav = useMemo(() => {
    if (demo) return [...routeNav, ...sampleNav];
    const live = buildShellNav(permittedGroups, readable);
    return operatorMode ? operatorNav(live) : live;
  }, [demo, permittedGroups, readable, operatorMode]);
  // Quick actions pass the same filter as the menu. Sample requests appear only in the demo.
  const quickActions = useMemo(
    () =>
      demo
        ? samplePrompts
        : operatorMode
          ? []
          : quickActionsFrom(permittedGroups, undefined, language, terms),
    [demo, permittedGroups, language, terms, operatorMode],
  );
  const displayNames = useMemo(
    // Without a menu connection there is nothing to wait for.
    () => displayNamesFrom(groups, language, terms, navigation ? typeNames : {}, roleNames),
    [groups, language, terms, navigation, typeNames, roleNames],
  );
  const access = useMemo(
    () => ({
      ready:
        (!navigation?.loadReadable || probedFrom === navigation) &&
        (!navigation?.loadAccountKind || kind !== null) &&
        !waiting,
      billing: !navigation?.loadBillingAccess
        ? ('off' as const)
        : billingAccess?.from === navigation
          ? billingAccess.allowed === 'failed'
            ? ('failed' as const)
            : ('known' as const)
          : ('pending' as const),
      readable,
      refresh: refreshNav,
      products: productItems,
      failed: navigation !== undefined && probeFailedFrom === navigation,
      retry: () => {
        setProbeFailedFrom(null);
        setProbedFrom(null);
        setBillingAccess((known) => (known?.allowed === 'failed' ? null : known));
        setRefresh((n) => n + 1);
      },
    }),
    [
      navigation,
      probedFrom,
      probeFailedFrom,
      kind,
      billingAccess,
      readable,
      refreshNav,
      waiting,
      productItems,
    ],
  );
  return {
    access,
    accountKindFailed: kind === 'failed',
    nav,
    products: productItems ?? NO_PRODUCTS,
    productsPlace: known ? (known.last ? 'last' : 'before') : productItems ? 'before' : 'wait',
    productsFailed: known?.failed ? (known.retrying ? 'loading' : 'failed') : false,
    retryProducts,
    agents: demo ? sampleAgents : [],
    quickActions,
    displayNames,
    demo,
    operatorMode,
  };
}

/** Sample workspaces for the demo page. Not used in the live panel. */
const DEMO_WORKSPACES: ShellWorkspaceData = {
  items: sampleWorkspaces,
  current: sampleWorkspaces[0]?.id ?? '',
};

/**
 * AI credit. In live use the number comes only from the server endpoint. With no endpoint or an empty response the counter is hidden.
 * Sample credit appears only on the demo page.
 */
function useShellCredit(demo: boolean): ShellCredit | null {
  const source = useViewData()?.credit;
  // The response is stored with the source it came from. When the source changes, the old number is not shown.
  const [loaded, setLoaded] = useState<{ from: unknown; value: ShellCredit | null }>({
    from: null,
    value: null,
  });
  useEffect(() => {
    if (demo || !source) return undefined;
    const ctrl = new AbortController();
    source.load(ctrl.signal).then(
      (value) => {
        if (!ctrl.signal.aborted) setLoaded({ from: source, value });
      },
      // If the request fails, the counter stays hidden. No made-up number is shown.
      () => undefined,
    );
    return () => ctrl.abort();
  }, [demo, source]);
  if (demo) return sampleCredit;
  return source && loaded.from === source ? loaded.value : null;
}

/**
 * Shell type. The media query decides it (`COMPACT_QUERY`).
 * While the virtual keyboard is open, the shell type does not change (AJA-3605 section 5, rule 5).
 * A keyboard shrinks only the visual viewport, but some browsers also resize the window.
 * Typing must not move the field to another layout. The new type applies once the keyboard closes.
 */
function useShellLayout(): boolean {
  const media = useCompactLayout();
  const keyboard = useVirtualKeyboard();
  const [compact, setCompact] = useState(media);
  if (!keyboard && compact !== media) setCompact(media);
  return compact;
}

/** Theme button of the top bar (mock-up AJA-880). It switches between light and dark. */
function ThemeButton({ label }: { label: string }) {
  const mode = useContext(ThemeModeContext);
  if (!mode) return null;
  const dark = mode.resolved === 'dark';
  return (
    <button
      type="button"
      className="shell-iconbtn shell-theme-btn"
      aria-label={label}
      aria-pressed={dark}
      onClick={() => mode.setChoice(dark ? 'light' : 'dark')}
    >
      <Moon aria-hidden="true" />
    </button>
  );
}

interface AppShellProps {
  children: ReactNode;
  /** Assist panel content. The content belongs to the `ai-studio` work. Without it, a short note appears. */
  assistant?: ReactNode;
}

/**
 * Application shell. The sidebar sits at the same DOM position on every screen.
 * On phones the sidebar becomes a drawer. This keeps state and focus across orientation changes.
 */
export function AppShell({ children, assistant }: AppShellProps) {
  const m = useMessage();
  const compact = useShellLayout();
  const [variant, setVariant] = useState<SidebarVariant>(readVariant);
  const [drawerOpen, setDrawerOpen] = useState(false);
  // The button that opened the menu. Focus returns to this button on close.
  const [opener, setOpener] = useState<'header' | 'menu' | 'search'>('header');
  const openerEl = useRef<HTMLElement | null>(null);
  const barRef = useRef<HTMLElement>(null);
  const [commandMode, setCommandMode] = useState<CommandMode>('search');
  const menuBtn = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const topRef = useRef<HTMLElement>(null);
  const vars = useThemeVars();
  const {
    access,
    accountKindFailed,
    nav,
    products,
    productsPlace,
    productsFailed,
    retryProducts,
    agents,
    quickActions,
    displayNames,
    demo,
    operatorMode,
  } = useShellNav();
  // The retry button goes away when the products arrive. Focus on it then moves to the page.
  const retryPressed = useRef(false);
  useLayoutEffect(() => {
    if (productsFailed || !retryPressed.current) return;
    retryPressed.current = false;
    const main = mainRef.current;
    if (!main || document.activeElement !== document.body) return;
    // The page is a focus target only for this moment. A later click does not focus it.
    main.tabIndex = -1;
    main.focus({ preventScroll: true });
    main.addEventListener('blur', () => main.removeAttribute('tabindex'), { once: true });
  }, [productsFailed]);
  const viewData = useViewData();
  const liveWorkspaces = viewData?.workspaces;
  const moduleEnvironment = viewData?.modules?.mode;
  const logoUrl = demo ? null : (viewData?.logoUrl ?? null);
  const workspaces = demo ? DEMO_WORKSPACES : liveWorkspaces;
  const credit = useShellCredit(demo);
  const isDrawer = compact;
  // Phone to wide screen: the open drawer closes (rule 3). Focus does not go to the opener.
  // The shell type is never part of a React `key`, so the tree and form data stay in place (rule 2).
  const [layoutWas, setLayoutWas] = useState(isDrawer);
  if (layoutWas !== isDrawer) {
    setLayoutWas(isDrawer);
    if (!isDrawer && drawerOpen) setDrawerOpen(false);
  }
  const modalOpen = isDrawer && drawerOpen;
  const [assistOpen, setAssistOpen] = useState(false);
  const assistBtn = useRef<HTMLButtonElement>(null);
  const assistOpener = useRef<HTMLElement | null>(null);
  const assistPanelRef = useRef<HTMLDivElement>(null);
  const assistCloseRef = useRef<HTMLButtonElement>(null);
  const assistReturnFocus = useRef(false);
  // On wide screens the panel is a column beside the page only if the page stays readable (AJA-4341).
  // Otherwise the panel opens on top of the page. On phones it is a full-height dialog.
  // In both dialog modes the rest of the shell becomes non-interactive.
  const shellRef = useRef<HTMLDivElement>(null);
  const [assistFits, setAssistFits] = useState(false);
  const dockMinWidth = assistDockMinWidth(variant === 'rail');
  useLayoutEffect(() => {
    const shell = shellRef.current;
    if (!shell) return undefined;
    const measure = () => setAssistFits(shell.clientWidth >= dockMinWidth);
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(shell);
    return () => observer.disconnect();
  }, [dockMinWidth]);
  const assistMode: AssistPanelMode = isDrawer ? 'sheet' : assistFits ? 'dock' : 'overlay';
  const assistModal = assistOpen && assistMode !== 'dock';
  // The phone panel does not cover the sample data note. The note sits outside and above the shell.
  // The note's visible height is the shell's top edge on screen. Without a note the value is 0.
  useLayoutEffect(() => {
    const shell = shellRef.current;
    if (!assistModal || !shell) return undefined;
    const property = '--shell-note-h';
    const measure = () =>
      shell.style.setProperty(property, `${Math.max(0, shell.getBoundingClientRect().top)}px`);
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, { passive: true });
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure);
      shell.style.removeProperty(property);
    };
  }, [assistModal]);
  // A wrapping identity strip has no fixed height. Keep focused content below it.
  useLayoutEffect(() => {
    const header = topRef.current;
    if (!isDrawer || !header) return undefined;
    const root = document.documentElement;
    const property = '--shell-identity-height';
    const previous = root.style.getPropertyValue(property);
    const measure = () =>
      root.style.setProperty(property, `${header.getBoundingClientRect().height}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    return () => {
      observer.disconnect();
      if (previous) root.style.setProperty(property, previous);
      else root.style.removeProperty(property);
    };
  }, [isDrawer]);

  // G-137 help panel. It uses the same right slot as the AI panel.
  const dockFits = useMedia(helpDockQuery(variant === 'rail'));
  const helpMode = !compact && dockFits ? 'dock' : 'drawer';
  const [helpOpen, setHelpOpen] = useState(false);
  const [helpTarget, setHelpTarget] = useState<HelpTarget>({ kind: 'page' });
  const [selfHelp, setSelfHelp] = useState(readSelfHelp);
  const helpTab = useRef<HTMLButtonElement>(null);
  // The panel is lazy-loaded. The element is kept in state so the focus effect reruns when it enters the DOM.
  const [helpPanel, setHelpPanel] = useState<HTMLElement | null>(null);
  const [helpLoaded, setHelpLoaded] = useState(false);
  const [HelpPanel, setHelpPanelView] = useState(lazyHelpPanel);
  // If the panel chunk fails, the shell stays in place and this message shows.
  const [helpFailed, setHelpFailed] = useState(false);
  // Count of the user's open requests. The open panel uses it to retry a failed help request.
  const [helpAttempt, setHelpAttempt] = useState(0);
  const helpTrigger = useRef<HTMLElement | null>(null);
  const helpReturn = useRef(false);
  // When the user opens the panel, focus moves to it. A page change does not move focus.
  const helpFocus = useRef(false);
  // The drawer becomes modal once the panel is drawn. If the panel chunk is late, there is no panel on screen.
  // Meanwhile the shell stays interactive and the user leaves by tapping the tab.
  const helpModal = helpOpen && helpMode === 'drawer' && helpPanel !== null;

  // On page change the panel drops the old field's help and returns to the page help.
  const { pathname } = useLocation();
  const [helpPath, setHelpPath] = useState(pathname);
  if (helpPath !== pathname) {
    setHelpPath(pathname);
    setHelpTarget({ kind: 'page' });
  }

  const openHelp = useCallback((target: HelpTarget, trigger: HTMLElement | null) => {
    helpTrigger.current = trigger;
    helpFocus.current = true;
    setHelpFailed(false);
    setHelpLoaded(true);
    setHelpTarget(target);
    setHelpAttempt((n) => n + 1);
    setAssistOpen(false);
    setHelpOpen(true);
  }, []);

  const closeHelp = useCallback(() => {
    helpReturn.current = true;
    helpFocus.current = false;
    setHelpOpen(false);
  }, []);

  // The panel chunk did not arrive. The panel closes, focus returns to the opener and the next press retries.
  const failHelp = useCallback(() => {
    setHelpLoaded(false);
    setHelpPanelView(lazyHelpPanel);
    setHelpFailed(true);
    closeHelp();
  }, [closeHelp]);

  const changeSelfHelp = useCallback((on: boolean) => {
    setSelfHelp(on);
    writeSelfHelp(on);
  }, []);

  const helpApi = useMemo<HelpApi>(
    () => ({
      selfHelp,
      open: openHelp,
      refresh: (next) => setHelpTarget((open) => refreshTarget(open, next)),
    }),
    [selfHelp, openHelp],
  );

  const changeVariant = (v: SidebarVariant) => {
    setVariant(v);
    writeVariant(v);
  };

  const returnFocus = useRef(false);

  const closeAssist = useCallback(() => {
    assistReturnFocus.current = true;
    setAssistOpen(false);
  }, []);

  const toggleAssist = useCallback((opener?: HTMLElement | null) => {
    setAssistOpen((was) => {
      if (was) {
        assistReturnFocus.current = true;
        return false;
      }
      assistOpener.current = opener ?? assistBtn.current;
      setHelpOpen(false);
      return true;
    });
  }, []);

  // The "request help" action (G-138). The help panel closes and the assistant panel opens.
  // When the assistant closes, focus returns to the element that opened help. This is mostly the field marker.
  const requestHelp = useCallback(() => {
    helpReturn.current = false;
    helpFocus.current = false;
    assistOpener.current = helpTrigger.current;
    setHelpOpen(false);
    setAssistOpen(true);
  }, []);

  const assistApi = useMemo<AssistPanelApi>(
    () => ({ open: assistOpen, toggle: toggleAssist, close: closeAssist }),
    [assistOpen, toggleAssist, closeAssist],
  );

  // When the panel opens, focus moves to the close button.
  useEffect(() => {
    if (assistOpen) assistCloseRef.current?.focus();
  }, [assistOpen]);

  // The screen can narrow while the docked panel is open. The panel then becomes a dialog and the
  // page becomes non-interactive. Focus that is outside the panel moves into it (AJA-4568).
  useEffect(() => {
    if (!assistModal || assistPanelRef.current?.contains(document.activeElement)) return;
    assistCloseRef.current?.focus();
  }, [assistModal]);

  // While the drawer, the phone assist panel or the help drawer is open, the rest of the shell is non-interactive.
  // When the panel closes, focus returns to the element that opened it. The element is made interactive first.
  useLayoutEffect(() => {
    const drawer = drawerRef.current;
    for (const el of [mainRef.current, topRef.current, barRef.current]) {
      el?.toggleAttribute('inert', modalOpen || assistModal || helpModal);
    }
    drawer?.toggleAttribute('inert', assistModal || helpModal);
    helpTab.current?.toggleAttribute('inert', modalOpen || assistModal || helpModal);
    if (!assistOpen && assistReturnFocus.current) {
      assistReturnFocus.current = false;
      const target = assistOpener.current?.isConnected ? assistOpener.current : assistBtn.current;
      target?.focus();
    }
  }, [assistOpen, assistModal, modalOpen, helpModal, isDrawer]);

  // Browser Back closes a modal panel. The page behind it may ask about an unsaved draft (VIEW-13), and
  // it takes the focus itself.
  const modal = modalOpen || assistModal || helpModal;
  useEffect(() => {
    if (!modal) return undefined;
    const close = () => {
      setDrawerOpen(false);
      setAssistOpen(false);
      setHelpOpen(false);
    };
    window.addEventListener('popstate', close);
    return () => window.removeEventListener('popstate', close);
  }, [modal]);

  const closeDrawer = useCallback(() => {
    returnFocus.current = true;
    setDrawerOpen(false);
  }, []);

  const openDrawer = (kind: 'header' | 'menu' | 'search', el: HTMLElement) => {
    openerEl.current = el;
    setOpener(kind);
    if (kind === 'search') setCommandMode('search');
    setDrawerOpen(true);
  };

  // When the drawer or the help panel closes, focus returns to the element that opened it.
  // `inert` is set in the effect above. This effect runs after it.
  useLayoutEffect(() => {
    if (!modalOpen && returnFocus.current) {
      returnFocus.current = false;
      const target = openerEl.current?.isConnected ? openerEl.current : menuBtn.current;
      target?.focus();
    }
    // When the panel closes, focus returns to the element that opened it: the tab or a help marker.
    if (!helpOpen && helpReturn.current) {
      helpReturn.current = false;
      const back = helpTrigger.current;
      (back?.isConnected ? back : helpTab.current)?.focus();
    }
  }, [modalOpen, helpModal, helpOpen]);

  // When the user opens the panel, focus moves to it. If focus is already in the panel, it stays.
  // The drawer is modal and covers the rest of the shell. When the panel switches from docked to drawer,
  // focus left outside also moves to the panel. In docked mode a page change does not move focus.
  useEffect(() => {
    if (!helpOpen) return;
    const p = helpPanel;
    if (!p || !(helpFocus.current || helpModal)) return;
    helpFocus.current = false;
    if (p.contains(document.activeElement)) return;
    p.querySelector<HTMLElement>('[data-help-close]')?.focus();
  }, [helpOpen, helpTarget, helpPanel, helpModal]);

  // The drawer is modal: Escape closes it from anywhere. The docked panel is not modal: Escape closes it
  // only when focus is in the panel, on its opener or on no element. So a user who closes a dropdown
  // in the form with Escape does not also close the help panel.
  useEffect(() => {
    if (!helpOpen) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const at = e.target instanceof Node ? e.target : null;
      const own =
        at === document.body ||
        [helpPanel, helpTab.current, helpTrigger.current].some((el) => !!at && el?.contains(at));
      if (helpModal || own) closeHelp();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [helpOpen, helpModal, helpPanel, closeHelp]);

  // On open, focus moves into the drawer. If focus is already inside, it stays put.
  useEffect(() => {
    if (!modalOpen) return;
    const d = drawerRef.current;
    if (!d || d.contains(document.activeElement)) return;
    // The "Ara" (search) button opens the command field. Other buttons open (focus) the close button.
    const field = opener === 'search' ? d.querySelector<HTMLElement>('.shell-sender input') : null;
    (field ?? d.querySelector<HTMLElement>('[data-drawer-close]'))?.focus();
  }, [modalOpen, opener]);

  useEffect(() => {
    if (!modalOpen) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) closeDrawer();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [modalOpen, closeDrawer]);

  // The last focused element in the shell. After a layout switch it tells where focus was.
  const lastFocus = useRef<FocusSnapshot | null>(null);
  useEffect(() => {
    const shell = shellRef.current;
    if (!shell) return undefined;
    const track = (e: Event) => {
      if (shell.contains(document.activeElement))
        lastFocus.current = snapshotFocus(document.activeElement);
      else if (e.type === 'focusin') lastFocus.current = null;
    };
    // Focus is tracked on the document. A window outside the shell then clears the old record,
    // so a layout switch does not pull focus out of that window (AJA-5166).
    document.addEventListener('focusin', track);
    // The selection range changes without a focus event. The last range is kept for rule 6.
    document.addEventListener('selectionchange', track);
    return () => {
      document.removeEventListener('focusin', track);
      document.removeEventListener('selectionchange', track);
    };
  }, []);

  // After a layout switch, focus stays on its element (rule 3). Two cases move it:
  // wide to phone: the menu is now inside the closed drawer, so focus goes to the menu button;
  // phone to wide: the focused element is gone (for example the close button), so focus goes to the menu.
  // If an element really was rebuilt, the fallback restores focus and selection on it (rule 6).
  // This effect runs after the `inert` effects above, so its targets are already interactive.
  const layoutBefore = useRef(isDrawer);
  useLayoutEffect(() => {
    if (layoutBefore.current === isDrawer) return;
    layoutBefore.current = isDrawer;
    const shell = shellRef.current;
    const drawer = drawerRef.current;
    const last = lastFocus.current;
    if (!shell || !drawer || !last) return;
    if (last.element.isConnected) {
      if (isDrawer && drawer.contains(last.element) && !drawerOpen) menuBtn.current?.focus();
      return;
    }
    if (restoreFocus(shell, last)) return;
    const target = isDrawer
      ? menuBtn.current
      : (drawer.querySelector<HTMLElement>('[aria-current="page"]') ??
        drawer.querySelector<HTMLElement>('[data-sb-top], a[href], button'));
    target?.focus();
    // `drawerOpen` is read at the moment of the switch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDrawer]);

  // The top bar shows the open workspace's name. Without data the name is hidden.
  const ws = workspaces?.items.find((w) => w.id === workspaces.current) ?? workspaces?.items[0];

  const shell = (
    <FocusDimProvider>
      <AssistPanelContext.Provider value={assistApi}>
        <HelpContext.Provider value={helpApi}>
          <div
            ref={shellRef}
            className="shell"
            style={vars}
            data-layout={isDrawer ? 'compact' : 'wide'}
            data-variant={variant}
            data-assist={assistOpen ? 'open' : 'closed'}
            data-assist-mode={assistMode}
            data-help={helpOpen ? helpMode : 'closed'}
          >
            <header
              ref={topRef}
              className="shell-identity"
              aria-label={m('shell.workspace.identity')}
            >
              {isDrawer && (
                <button
                  ref={menuBtn}
                  type="button"
                  className="shell-iconbtn"
                  aria-label={m('shell.nav.openMenu')}
                  aria-expanded={drawerOpen && opener === 'header'}
                  aria-controls="shell-drawer"
                  onClick={(e) => openDrawer('header', e.currentTarget)}
                >
                  <List aria-hidden="true" />
                </button>
              )}
              {operatorMode ? (
                <OperatorBanner />
              ) : (
                <WorkspaceIdentity
                  tenant={ws?.name}
                  environment={
                    demo || viewData?.testSite
                      ? 'example'
                      : viewData?.testSite === undefined && moduleEnvironment === 'live'
                        ? undefined
                        : moduleEnvironment
                  }
                  mode={viewData?.search ? commandMode : 'menu'}
                  logoUrl={logoUrl}
                />
              )}
              <UnreadNotifications />
              {/* The panel opens only on click, touch, Enter and Space. Mouse hover does not open it. */}
              <button
                ref={assistBtn}
                type="button"
                className="shell-iconbtn shell-assist-btn"
                aria-label={m('shell.assist.title')}
                aria-expanded={assistOpen}
                aria-controls={ASSIST_PANEL_ID}
                onClick={(e) => toggleAssist(e.currentTarget)}
              >
                <Sparkle aria-hidden="true" />
              </button>
              <ThemeButton label={m('shell.workspace.darkTheme')} />
            </header>
            {isDrawer && (
              <div
                className="shell-backdrop"
                data-open={drawerOpen ? 'true' : 'false'}
                aria-hidden="true"
                onClick={closeDrawer}
              />
            )}
            <div
              ref={drawerRef}
              id="shell-drawer"
              className="shell-aside"
              data-open={isDrawer ? (drawerOpen ? 'true' : 'false') : undefined}
              {...(isDrawer
                ? { role: 'dialog', 'aria-modal': drawerOpen, 'aria-label': m('shell.nav.drawer') }
                : { role: 'complementary' })}
            >
              {isDrawer && (
                <button
                  type="button"
                  className="shell-iconbtn shell-drawer-close"
                  data-drawer-close=""
                  aria-label={m('shell.nav.closeMenu')}
                  onClick={closeDrawer}
                >
                  <X aria-hidden="true" />
                </button>
              )}
              <Sidebar
                variant={variant}
                onVariantChange={changeVariant}
                nav={nav}
                products={products}
                productsPlace={productsPlace}
                agents={agents}
                workspaces={workspaces}
                quickActions={quickActions}
                credit={credit}
                compact={isDrawer}
                onNavigate={isDrawer ? closeDrawer : undefined}
                grouped={!demo}
                commandMode={commandMode}
                onCommandModeChange={setCommandMode}
                logoUrl={logoUrl}
              />
            </div>
            <main ref={mainRef} className="shell-main" id="main">
              <OfflineNotice />
              {accountKindFailed && (
                <div className="shell-hd-err" role="alert">
                  <WarningCircle aria-hidden="true" />
                  <span>{m('shell.page.accountKindError')}</span>
                </div>
              )}
              {productsFailed && (
                <div className="shell-hd-err" role="alert">
                  <WarningCircle aria-hidden="true" />
                  <span>
                    {m(
                      productsFailed === 'loading'
                        ? 'shell.products.loading'
                        : 'shell.products.failed',
                    )}
                  </span>
                  <Button
                    loading={productsFailed === 'loading'}
                    onClick={() => {
                      retryPressed.current = true;
                      retryProducts();
                    }}
                  >
                    {m('collection.state.retry')}
                  </Button>
                </div>
              )}
              {helpFailed && (
                <div className="shell-hd-err" role="alert">
                  <WarningCircle aria-hidden="true" />
                  <span>{m('shell.help.loadFailed')}</span>
                </div>
              )}
              {selfHelp && (
                <div className="shell-help-bar">
                  <HelpMarker target={{ kind: 'page' }} />
                </div>
              )}
              <ShellAccessContext.Provider value={access}>{children}</ShellAccessContext.Provider>
            </main>
            <AssistPanel
              open={assistOpen}
              mode={assistMode}
              onClose={closeAssist}
              panelRef={assistPanelRef}
              closeRef={assistCloseRef}
            >
              {assistant}
            </AssistPanel>
            {helpLoaded ? (
              <HelpBoundary fallback={helpPlaceholder} onError={failHelp}>
                <Suspense fallback={helpPlaceholder}>
                  <HelpPanel
                    ref={setHelpPanel}
                    open={helpOpen}
                    mode={helpMode}
                    target={helpTarget}
                    attempt={helpAttempt}
                    selfHelp={selfHelp}
                    onSelfHelpChange={changeSelfHelp}
                    onClose={closeHelp}
                    tasks={quickActions}
                    onRequestHelp={requestHelp}
                  />
                </Suspense>
              </HelpBoundary>
            ) : (
              helpPlaceholder
            )}
            <button
              ref={helpTab}
              type="button"
              className="shell-help-tab"
              aria-expanded={helpOpen}
              aria-controls="shell-help"
              onPointerEnter={preloadHelpPanel}
              onFocus={preloadHelpPanel}
              onClick={() => {
                if (!helpOpen) return openHelp({ kind: 'page' }, helpTab.current);
                // The user pressed the tab. Focus stays on the tab and does not go to the marker that opened the panel.
                helpTrigger.current = helpTab.current;
                return closeHelp();
              }}
            >
              <Question aria-hidden="true" />
              <span className="shell-help-tab-t">{m('shell.help.title')}</span>
            </button>
            {isDrawer && !operatorMode && (
              <BottomBar
                ref={barRef}
                open={drawerOpen}
                opener={opener === 'header' ? null : opener}
                onMenu={(e) => openDrawer('menu', e.currentTarget)}
                onSearch={(e) => openDrawer('search', e.currentTarget)}
              />
            )}
          </div>
        </HelpContext.Provider>
      </AssistPanelContext.Provider>
    </FocusDimProvider>
  );
  return <DisplayNamesContext.Provider value={displayNames}>{shell}</DisplayNamesContext.Provider>;
}
