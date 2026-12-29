import { CheckCircle, SignOut, XCircle } from '@phosphor-icons/react';
import { Button, message } from 'antd';
import { useEffect, useRef, useState } from 'react';

import { readConsent, saveConsent, subscribeConsent, VENDOR_IDS } from '@/analytics/consent';
import { readAnalyticsSettings, SETTINGS_KEYS } from '@/analytics/settings';

import {
  useFormat,
  type Formatter,
  type MessageKey,
  type SaveLanguage,
  useMessage,
} from '@/app/locale';
import { useLanguageChoice } from '@/app/locale/useLanguageChoice';
import { rtlIconProps } from '@/design/icon-direction';

import { sampleUser } from '../sampleData';
import type { ShellAccount, ShellCredit } from '../view-data';
import { useViewData } from '../view-data';

import { LanguageSelect } from './LanguageSelect';

interface SidebarFooterProps {
  rail: boolean;
  /** AI credit. If absent, the meter is not rendered. */
  credit?: ShellCredit | null;
}

/** Initials of the first two words of the name. Example: "Test User" -> "TU". Letters are upper-cased using the user's locale. */
function initialsOf(name: string, format: Formatter): string {
  return name
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, name.includes(' ') ? 2 : 1)
    .map((word) => format.upper(word.charAt(0)))
    .join('');
}

/** Shows the signed-in person if there is one, otherwise the demo page's sample person. */
function cardUser(account: ShellAccount | undefined, format: Formatter) {
  if (!account) return sampleUser;
  const name = account.fullName?.trim() || account.user;
  // With a name, the ID appears on the second line. Without a name, the ID is written once.
  return {
    name,
    role: name === account.user ? '' : account.user,
    initials: initialsOf(name, format),
  };
}

/** Is the credit valid? Total must be greater than zero, used must be zero or greater. */
function validCredit(credit: ShellCredit | null): credit is ShellCredit {
  return (
    credit !== null &&
    Number.isFinite(credit.used) &&
    Number.isFinite(credit.total) &&
    credit.total > 0 &&
    credit.used >= 0
  );
}

/** AI credit ring. The numbers come from the server. */
function CreditRing({ rail, credit }: { rail: boolean; credit: ShellCredit }) {
  const m = useMessage();
  const format = useFormat();
  const percent = Math.min(100, Math.round((credit.used / credit.total) * 100));
  const r = 15;
  const c = 2 * Math.PI * r;
  return (
    <div className="shell-ring">
      <svg
        width="36"
        height="36"
        viewBox="0 0 36 36"
        role="img"
        aria-label={m('shell.footer.creditRing', { percent })}
      >
        <circle cx="18" cy="18" r={r} fill="none" strokeWidth="3" className="shell-ring-track" />
        <circle
          cx="18"
          cy="18"
          r={r}
          fill="none"
          strokeWidth="3"
          strokeLinecap="round"
          className="shell-ring-value"
          strokeDasharray={`${(c * percent) / 100} ${c}`}
          transform="rotate(-90 18 18)"
        />
      </svg>
      {!rail && (
        <span className="shell-ws-t">
          <b>{m('shell.footer.credit')}</b>
          <small>
            {m('shell.footer.creditValue', {
              used: format.number(credit.used),
              total: format.number(credit.total),
            })}
          </small>
        </span>
      )}
    </div>
  );
}

function SidebarLanguage({
  rail,
  save,
  languageCodes,
  profileLanguageCode,
}: {
  rail: boolean;
  save: SaveLanguage;
  languageCodes: readonly string[] | undefined;
  profileLanguageCode: string | undefined;
}) {
  const choice = useLanguageChoice(save, languageCodes, profileLanguageCode);
  return rail ? null : <LanguageSelect choice={choice} />;
}

/**
 * B1: AI credit and user. The darkest surface of the sidebar.
 * Without credit data the meter is not rendered. No made-up numbers are shown.
 */
export function SidebarFooter({ rail, credit = null }: SidebarFooterProps) {
  const viewData = useViewData();
  const format = useFormat();
  const user = cardUser(viewData?.account, format);
  return (
    <div className="shell-foot" data-rail={rail ? 'true' : 'false'}>
      {validCredit(credit) ? <CreditRing rail={rail} credit={credit} /> : null}
      <div className="shell-user">
        <span className="shell-av" aria-hidden="true">
          {user.initials}
        </span>
        {rail ? (
          <span className="shell-vh">{user.name}</span>
        ) : (
          <span className="shell-ws-t">
            <b>{user.name}</b>
            <small>{user.role}</small>
          </span>
        )}
      </div>
      {/* The narrow rail has no room for the list. The wide sidebar and the phone drawer show the list. */}
      {viewData?.saveLanguage ? (
        <SidebarLanguage
          rail={rail}
          save={viewData.saveLanguage}
          languageCodes={viewData.languageCodes}
          profileLanguageCode={viewData.profileLanguageCode}
        />
      ) : null}
      <ConsentWithdraw rail={rail} />
      {viewData?.signOut ? <SignOutButton rail={rail} signOut={viewData.signOut} /> : null}
    </div>
  );
}

/** A toast keeps the element it was opened with. The text is read here, so it follows the language. */
function ToastText({ textKey }: { textKey: MessageKey }) {
  const m = useMessage();
  return <span aria-hidden="true">{m(textKey)}</span>;
}

function isMeasuring(): boolean {
  const settings = readAnalyticsSettings();
  const consent = readConsent();
  return VENDOR_IDS.some((id) => settings[SETTINGS_KEYS[id]] !== undefined && consent[id] === true);
}

/**
 * Panel consent withdrawal action (CW-P43, CW-P44, G-135).
 * Appears while at least one configured vendor has consent and closes all connections immediately.
 * In compact rail mode a visual toast confirms withdrawal while the `status` region announces it once.
 */
function focusSiblingControl(container: HTMLElement | null) {
  const scope =
    container?.closest('#shell-drawer, aside, nav, .shell-foot') ?? container?.parentElement;
  if (!scope) return;
  const candidates = Array.from(
    scope.querySelectorAll<HTMLElement>(
      'button:not(:disabled), a[href], [role="combobox"], input:not(:disabled), [tabindex]:not([tabindex="-1"])',
    ),
  ).filter((el) => {
    if (el.closest('.shell-vh') || el.closest('[inert]') || el.closest('[hidden]')) return false;
    const style = getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden';
  });
  candidates[0]?.focus();
}

function ConsentWithdraw({ rail }: { rail: boolean }) {
  const m = useMessage();
  const [active, setActive] = useState(isMeasuring);
  const [done, setDone] = useState(false);
  const rootRef = useRef<HTMLElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const moveFocus = useRef(false);
  const [toast, toastHolder] = message.useMessage();

  useEffect(
    () =>
      subscribeConsent(() => {
        const next = isMeasuring();
        setActive(next);
        if (next) setDone(false);
      }),
    [],
  );

  useEffect(() => {
    if (done && !active && moveFocus.current) {
      moveFocus.current = false;
      focusSiblingControl(rootRef.current);
    }
  }, [done, active]);

  const withdraw = () => {
    const activeEl = document.activeElement;
    moveFocus.current = Boolean(
      buttonRef.current && (activeEl === buttonRef.current || buttonRef.current.contains(activeEl)),
    );
    const none: Partial<Record<(typeof VENDOR_IDS)[number], boolean>> = {};
    for (const id of VENDOR_IDS) none[id] = false;
    saveConsent(none);
    setDone(true);
    if (rail) {
      void toast.open({
        type: 'info',
        icon: (
          <span className="anticon" aria-hidden="true">
            <CheckCircle />
          </span>
        ),
        content: <ToastText textKey="shell.footer.consentWithdrawn" />,
      });
    }
  };

  if (!active && !done) return null;
  if (rail) {
    return (
      <>
        {toastHolder}
        {active ? (
          <div className="shell-signout">
            <Button
              ref={buttonRef}
              type="text"
              icon={<XCircle aria-hidden="true" />}
              onClick={withdraw}
              style={{ color: 'inherit', justifyContent: 'center' }}
              aria-label={m('shell.footer.consentWithdraw')}
            />
          </div>
        ) : null}
        <span
          ref={(el) => {
            rootRef.current = el;
          }}
          className="shell-vh"
          role="status"
        >
          {done ? m('shell.footer.consentWithdrawn') : ''}
        </span>
      </>
    );
  }
  return (
    <div
      ref={(el) => {
        rootRef.current = el;
      }}
      className="shell-signout"
    >
      {toastHolder}
      {active ? (
        <Button
          ref={buttonRef}
          type="text"
          block
          icon={<XCircle aria-hidden="true" />}
          onClick={withdraw}
          style={{ color: 'inherit', justifyContent: 'flex-start' }}
        >
          {m('shell.footer.consentWithdraw')}
        </Button>
      ) : null}
      <span className={!done ? 'shell-vh' : undefined} role="status">
        {done ? m('shell.footer.consentWithdrawn') : ''}
      </span>
    </div>
  );
}

type SignOutPhase = 'idle' | 'pending' | 'failed';

/**
 * B1: sign-out button. No second request is sent while one is in flight.
 * If the request fails, the session stays open and a plain error text appears.
 * In compact mode there is no room for text, so the error appears as a short antd `message` toast (Ö-2).
 * In both modes the screen reader hears the text once, from the `alert` region next to the button.
 */
function SignOutButton({ rail, signOut }: { rail: boolean; signOut: () => Promise<void> }) {
  const m = useMessage();
  const [phase, setPhase] = useState<SignOutPhase>('idle');
  const busy = useRef(false);
  // Uses its own holder, so the toast appears even without the antd `App` wrapper.
  const [toast, toastHolder] = message.useMessage();

  const run = () => {
    if (busy.current) return;
    busy.current = true;
    setPhase('pending');
    signOut().then(
      () => {
        // On successful sign-out the browser leaves the page or the sign-in screen opens.
        busy.current = false;
      },
      () => {
        busy.current = false;
        setPhase('failed');
        if (rail) {
          // The toast is visual only. The announcement lives in the `alert` region, so the text is not read twice.
          // The icon is hidden too: the antd icon carries the English name "close-circle" (review 2, K-2).
          // The `anticon` class gives the icon antd's error colour and spacing.
          void toast.open({
            type: 'error',
            icon: (
              <span className="anticon" aria-hidden="true">
                <XCircle />
              </span>
            ),
            content: <ToastText textKey="shell.footer.signOutError" />,
          });
        }
      },
    );
  };

  return (
    <div className="shell-signout">
      {toastHolder}
      <Button
        type="text"
        block={!rail}
        icon={<SignOut aria-hidden="true" {...rtlIconProps('SignOut')} />}
        loading={phase === 'pending'}
        onClick={run}
        // Text colour comes from the footer card's surface.
        style={{ color: 'inherit', justifyContent: rail ? 'center' : 'flex-start' }}
        {...(rail ? { 'aria-label': m('shell.footer.signOut') } : {})}
      >
        {rail ? null : m('shell.footer.signOut')}
      </Button>
      <span className="shell-vh" role="status">
        {phase === 'pending' ? m('shell.footer.signingOut') : ''}
      </span>
      {phase === 'failed' ? (
        <p role="alert" className={rail ? 'shell-vh' : undefined} style={{ margin: 0 }}>
          {m('shell.footer.signOutError')}
        </p>
      ) : null}
    </div>
  );
}
