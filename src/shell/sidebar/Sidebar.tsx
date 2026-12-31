import { Sparkle } from '@phosphor-icons/react';
import { Tooltip } from 'antd';
import { Fragment, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';

import { useLanguage, useTenantTerms, useMessage } from '@/app/locale';

import type { QuickAction } from '../nav';
import { groupNavigation, localizeNav } from '../nav';
import { productLeaves } from '../productNav';
import type { ShellProduct } from '../products';
import { hasDeeperLink, isPathActive } from '../navMatch';
import { routes } from '../paths';
import type { Agent, NavEntry, NavGroup, NavLeaf } from '../sampleData';
import { shellTokens } from '../tokens';
import type { ShellCredit, ShellWorkspaceData } from '../view-data';
import { CommandBox } from './CommandBox';
import type { CommandMode } from './CommandBox';
import type { FlyoutContent, OpenedBy } from './FlyoutItem';
import { FlyoutItem } from './FlyoutItem';
import { useWideKit } from '../layout/wideKit';
import { SidebarFooter } from './SidebarFooter';
import { WorkspaceSwitcher } from './WorkspaceSwitcher';

export type SidebarVariant = 'solid' | 'rail';

/**
 * Place of the product group. `before`: before administration. `last`: at the end, because the
 * products came after administration was drawn. `wait`: administration waits for the products.
 */
export type ProductsPlace = 'before' | 'last' | 'wait';

export interface SidebarProps {
  variant: SidebarVariant;
  onVariantChange: (v: SidebarVariant) => void;
  nav: NavEntry[];
  agents: Agent[];
  /** Workspace products, for example mail. They appear only in the grouped menu. If empty, no group. */
  products?: readonly ShellProduct[];
  productsPlace?: ProductsPlace;
  /** Workspaces. If absent, only the logo is shown. */
  workspaces?: ShellWorkspaceData | undefined;
  /** Quick actions of the command box. If empty, the section is not rendered. */
  quickActions?: readonly QuickAction[];
  /** AI credit. If absent, the meter is not rendered. */
  credit?: ShellCredit | null;
  /** Phone shell. The flyout opens below the item. */
  compact?: boolean;
  /** AI contract: neither menu variant may offer tenant record search to operators. */
  operatorMode?: boolean;
  /** Called on navigating to a page. On phones it closes the drawer. */
  onNavigate?: (() => void) | undefined;
  /** Live work is grouped by task. The isolated legacy demo retains its flyouts. */
  grouped?: boolean;
  commandMode?: CommandMode;
  onCommandModeChange?: (mode: CommandMode) => void;
  /** Same-origin tenant logo path from bootstrap branding (G-67). */
  logoUrl?: string | null | undefined;
}

interface OpenState {
  id: string;
  by: OpenedBy;
}

const COMMAND_ID = 'command';

export function Sidebar({
  variant,
  onVariantChange,
  nav: sourceNav,
  agents,
  products = [],
  productsPlace = 'before',
  workspaces,
  quickActions = [],
  credit = null,
  compact = false,
  operatorMode = false,
  onNavigate,
  grouped = false,
  commandMode,
  onCommandModeChange,
  logoUrl,
}: SidebarProps) {
  const m = useMessage();
  // Rail, the right-hand panel and the gliding background come from the wide-screen chunk.
  // Until it arrives the sidebar is drawn solid (AJA-3667).
  const kit = useWideKit(!compact);
  const rail = variant === 'rail' && kit !== null;
  // The menu follows the account's language and tenant terms (AJA-3611, CW-P19).
  const language = useLanguage();
  const terms = useTenantTerms();
  const nav = useMemo(() => localizeNav(sourceNav, language, terms), [sourceNav, language, terms]);
  const [open, setOpen] = useState<OpenState | null>(null);
  const openTimer = useRef<number | undefined>(undefined);
  const closeTimer = useRef<number | undefined>(undefined);
  const rootRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const baseId = useId();

  const clearTimers = () => {
    window.clearTimeout(openTimer.current);
    window.clearTimeout(closeTimer.current);
  };

  useEffect(() => clearTimers, []);

  // An open flyout closes when the page changes.
  const [prevPath, setPrevPath] = useState(location.pathname);
  if (prevPath !== location.pathname) {
    setPrevPath(location.pathname);
    setOpen(null);
  }

  const openNow = useCallback((id: string, by: OpenedBy) => {
    clearTimers();
    setOpen((cur) => (cur?.id === id && cur.by !== 'hover' && by === 'hover' ? cur : { id, by }));
  }, []);

  const close = useCallback(() => {
    clearTimers();
    setOpen(null);
  }, []);

  const hoverOpen = useCallback(
    (id: string) => {
      clearTimers();
      openTimer.current = window.setTimeout(
        () => openNow(id, 'hover'),
        shellTokens.flyout.openDelay,
      );
    },
    [openNow],
  );

  const hoverClose = useCallback(() => {
    window.clearTimeout(openTimer.current);
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => {
      setOpen((cur) => (cur?.by === 'hover' ? null : cur));
    }, shellTokens.flyout.closeDelay);
  }, []);

  const hoverKeep = useCallback(() => {
    window.clearTimeout(closeTimer.current);
  }, []);

  const handleNavigate = useCallback(() => {
    close();
    onNavigate?.();
  }, [close, onNavigate]);

  // An outside click closes the open flyout.
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      const host = rootRef.current?.querySelector(`[data-fly-host="${open.id}"]`);
      if (host && target && host.contains(target)) return;
      close();
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open, close]);

  const isActive = (to: string) => isPathActive(to, location.pathname);
  // A link with a deeper menu link below it is active only on its own path (AJA-4346).
  const leafPaths = nav.flatMap((e) => (e.kind === 'group' ? [] : [e.to]));

  // Up and down arrow keys move between top-level items.
  const onNavKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const target = e.target as HTMLElement;
    if (!target.matches('[data-sb-top]')) return;
    const all = Array.from(rootRef.current?.querySelectorAll<HTMLElement>('[data-sb-top]') ?? []);
    const i = all.indexOf(target);
    if (i < 0) return;
    e.preventDefault();
    const next = all[(i + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length];
    next?.focus();
  };

  const flyProps = (id: string) => ({
    id,
    flyId: `${baseId}-fly-${id}`,
    open: open?.id === id,
    openedBy: open?.id === id ? open.by : null,
    rail,
    compact,
    kit,
    onOpen: openNow,
    onClose: close,
    onHoverOpen: hoverOpen,
    onHoverClose: hoverClose,
    onHoverKeep: hoverKeep,
  });

  const renderGroup = (g: NavGroup) => {
    const content: FlyoutContent = {
      title: g.label,
      ...(g.badge === undefined ? {} : { badge: g.badge }),
      items: g.children.map((c) => ({
        key: c.id,
        render: (itemProps) => (
          <NavLink
            to={c.to}
            className="shell-item"
            data-nav-link=""
            onClick={handleNavigate}
            {...itemProps}
          >
            <span className="shell-ic" aria-hidden="true">
              <c.icon />
            </span>
            <span className="shell-lb">{c.label}</span>
            {c.badge !== undefined && <span className="shell-badge">{c.badge}</span>}
          </NavLink>
        ),
      })),
      ai: {
        label: m('shell.nav.aiAction', { name: g.label }),
        onClick: () => {
          navigate(routes.assistant(), { state: { q: '', context: g.id } });
          handleNavigate();
        },
      },
    };
    const active = g.children.some((c) => isActive(c.to));
    return (
      <FlyoutItem
        key={g.id}
        {...flyProps(g.id)}
        label={g.label}
        icon={g.icon}
        active={active}
        {...(g.badge === undefined ? {} : { badge: g.badge })}
        content={content}
      />
    );
  };

  const renderLeaf = (l: NavLeaf) => {
    // The badge text joins the link name. Example: "Pending: 2 pending tasks".
    const badgeText = l.badge !== undefined && l.badgeLabel ? l.badgeLabel : undefined;
    const props = {
      className: 'shell-item',
      'data-nav-link': '',
      'data-sb-top': '',
      // Explicit native tab stop also enables link traversal in macOS WebKit.
      tabIndex: 0,
      onClick: handleNavigate,
      onFocus: close,
      ...(rail ? { 'aria-label': badgeText ? `${l.label}: ${badgeText}` : l.label } : {}),
    };
    const body = (
      <>
        <span className="shell-ic" aria-hidden="true">
          <l.icon />
        </span>
        <span className="shell-lb">{l.label}</span>
        {l.badge !== undefined &&
          (badgeText ? (
            <>
              <span className="shell-badge" aria-hidden="true">
                {l.badge}
              </span>
              <span className="shell-vh">: {badgeText}</span>
            </>
          ) : (
            <span className="shell-badge">{l.badge}</span>
          ))}
      </>
    );
    // A task link (for example a new request) is the current page only on its own address (AJA-6599).
    // An external page is a plain anchor: the browser loads it and the panel prefix is not added.
    const link = l.external ? (
      <a {...props} href={l.to}>
        {body}
      </a>
    ) : l.action ? (
      <NavLink {...props} to={l.to} end data-nav-task="">
        {body}
      </NavLink>
    ) : (
      <NavLink {...props} to={l.to} end={l.to === '/' || hasDeeperLink(l.to, leafPaths)}>
        {body}
      </NavLink>
    );
    return (
      <li key={l.id}>
        {rail ? (
          <Tooltip title={l.label} placement="right" mouseEnterDelay={0.06}>
            {link}
          </Tooltip>
        ) : (
          link
        )}
      </li>
    );
  };

  const renderAgent = (a: Agent) => {
    const statusText = m(`shell.agent.${a.status}`);
    const content: FlyoutContent = {
      title: a.name,
      wide: true,
      body: (
        <div className="shell-agent-b">
          <p className="shell-agent-st" data-status={a.status}>
            <span className="shell-st" data-status={a.status} aria-hidden="true" />
            {statusText}
          </p>
          <p>{a.task}</p>
          <p className="shell-muted">{m('shell.agent.lastEvent', { when: a.lastEvent })}</p>
        </div>
      ),
      items: [
        {
          key: 'open',
          render: (itemProps) => (
            <NavLink
              to={routes.agent(a.id)}
              className="shell-item"
              data-nav-link=""
              onClick={handleNavigate}
              {...itemProps}
            >
              <span className="shell-lb">{m('shell.agent.open')}</span>
            </NavLink>
          ),
        },
      ],
    };
    return (
      <FlyoutItem
        key={a.id}
        {...flyProps(`agent-${a.id}`)}
        label={a.name}
        description={statusText}
        icon={a.icon}
        status={a.status}
        active={isActive(routes.agent(a.id))}
        content={content}
      />
    );
  };

  // The products come after the review group and before administration. Late products go to the end.
  const groupedSections = () => {
    const sections = groupNavigation(nav, language, terms);
    const at = sections.findIndex((section) => section.id === 'management');
    if (productsPlace === 'wait') return at < 0 ? sections : sections.slice(0, at);
    if (products.length === 0) return sections;
    sections.splice(at < 0 || productsPlace === 'last' ? sections.length : at, 0, {
      id: 'products',
      label: m('shell.products.title'),
      children: productLeaves(products, m),
    });
    return sections;
  };

  return (
    <div
      ref={rootRef}
      className="shell-sb"
      data-variant={rail ? 'rail' : 'solid'}
      data-compact={compact ? 'true' : 'false'}
      // Tests wait for this mark before checking hover, rail and the gliding background.
      data-wide={kit ? 'ready' : undefined}
    >
      <div className="shell-sb-top">
        <WorkspaceSwitcher rail={rail} data={workspaces} logoUrl={logoUrl} />
        {kit && (
          <kit.RailToggle rail={rail} onToggle={() => onVariantChange(rail ? 'solid' : 'rail')} />
        )}
      </div>

      {/* On a phone this whole part scrolls below the header. On a wide screen only the menu scrolls. */}
      <div className="shell-sb-body">
        <div className="shell-sb-scroll">
          {/* Mock-up AJA-880: the wide sidebar has no command field. The phone menu keeps it for "Ara". */}
          {compact && !operatorMode && (
            <CommandBox
              actions={quickActions}
              mode={commandMode}
              onModeChange={onCommandModeChange}
              {...(onNavigate ? { onSubmitted: onNavigate } : {})}
            />
          )}

          <nav
            aria-label={m('shell.nav.label')}
            className="shell-glide-host"
            onKeyDown={onNavKeyDown}
          >
            {kit && <kit.GlideLayer />}
            {rail && !operatorMode && (
              <ul className="shell-list">
                <FlyoutItem
                  {...flyProps(COMMAND_ID)}
                  label={m('shell.command.label')}
                  icon={Sparkle}
                  active={false}
                  content={{
                    title: m('shell.command.label'),
                    wide: true,
                    body: (
                      <CommandBox
                        actions={quickActions}
                        mode={commandMode}
                        onModeChange={onCommandModeChange}
                        onSubmitted={handleNavigate}
                      />
                    ),
                    items: [],
                  }}
                />
              </ul>
            )}
            {grouped ? (
              groupedSections().map((section) => (
                <Fragment key={section.id}>
                  <h2 id={`${baseId}-${section.id}`} className={rail ? 'shell-vh' : 'shell-sec'}>
                    {section.label}
                  </h2>
                  <ul className="shell-list" aria-labelledby={`${baseId}-${section.id}`}>
                    {section.children.map(renderLeaf)}
                  </ul>
                </Fragment>
              ))
            ) : (
              <>
                {!rail && <h2 className="shell-sec">{m('shell.nav.sectionMain')}</h2>}
                <ul className="shell-list">
                  {nav.map((e) => (e.kind === 'group' ? renderGroup(e) : renderLeaf(e)))}
                </ul>
              </>
            )}
            {/* Without agent data the section is hidden. No made-up agents are shown. */}
            {agents.length > 0 && (
              <>
                {!rail && <h2 className="shell-sec">{m('shell.nav.sectionAgents')}</h2>}
                <ul
                  className="shell-list"
                  aria-label={rail ? m('shell.nav.sectionAgents') : undefined}
                >
                  {agents.map(renderAgent)}
                </ul>
              </>
            )}
          </nav>
        </div>

        <SidebarFooter rail={rail} credit={credit} />
      </div>
    </div>
  );
}
