import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useLanguage, useTenantTerms } from '@/app/locale';
import type { ShellAccess } from '../access';
import type { DisplayNames } from '../display-names';
import { sampleAgents, sampleNav, samplePrompts } from '../sampleData';
import type { ProductsPlace } from '../sidebar/Sidebar';
import type { AccountKind } from '../view-data';
import { useViewData } from '../view-data';
import { isDemoEnabled, isDemoPath } from '@/app/demo-mode';
import { BILLING_ACCESS, OPERATOR_ACCESS, RESELLER_LINK_DOCTYPE } from '@/modules';

import { operatorNav, useOperatorMode } from '../operator-mode';
import type { QuickAction } from '../nav';
import {
  buildShellNav,
  displayNamesFrom,
  navFromModuleScreens,
  navFromSidebars,
  permittedNav,
  quickActionsFrom,
  requiredDocTypes,
  routeNav,
} from '../nav';
import type { ShellProduct } from '../products';
import type { NavEntry, NavGroup, NavLeaf } from '../sampleData';

/** Demo pages exist only in the e2e build. The condition is fixed at build time. */
const DEMO_ENABLED = isDemoEnabled(import.meta.env.MODE);

const NO_PRODUCTS: readonly ShellProduct[] = [];
const NO_SCREENS: NavLeaf[] = [];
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
export function useShellNav(): {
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
  // CW-P80: module screens from the versioned manifest. A failed refetch keeps the old links.
  const [screens, setScreens] = useState<{ from: unknown; links: NavLeaf[] } | null>(null);
  useEffect(() => {
    if (!navigation?.loadModuleScreens) return undefined;
    const ctrl = new AbortController();
    navigation.loadModuleScreens(ctrl.signal).then(
      (list) => {
        if (!ctrl.signal.aborted)
          setScreens({ from: navigation, links: navFromModuleScreens(list) });
      },
      () => undefined,
    );
    return () => ctrl.abort();
  }, [navigation, refresh]);
  const screenLinks = screens && screens.from === navigation ? screens.links : NO_SCREENS;
  const {
    operator,
    waiting,
    failed: operatorFailed,
    operatorMode,
  } = useOperatorMode(navigation, refresh);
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
  const known = !operatorMode && !demo && products?.from === navigation ? products : null;
  const productItems =
    operatorMode || demo || !navigation?.loadProducts ? NO_PRODUCTS : (known?.items ?? null);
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
    const live = buildShellNav(permittedGroups, readable, screenLinks);
    return operatorMode ? operatorNav(live) : live;
  }, [demo, permittedGroups, readable, operatorMode, screenLinks]);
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
      operatorFailed,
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
      productItems,
      waiting,
      operatorFailed,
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
