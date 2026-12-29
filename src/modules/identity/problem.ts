/** Turns an error of the identity client into the name of a screen text. */
import { startLoginUrl } from '@/auth';

import { failureKind, type FailureKind } from '../data';
import type { AddressProblem } from './address';
import type { Place } from './draft';

const CODES = {
  IdentityConsoleNotConfigured: 'setup',
  IdentityConsoleSignInAgain: 'signIn',
  IdentityConsoleNoAccount: 'noAccount',
  // The session does not carry the identity of this person.
  IdentityLinkMissing: 'signIn',
  ReauthenticationRequired: 'stale',
  // The service refused the invitation for a known reason. Nothing new was saved.
  IdentityConsoleMailFailed: 'mailFailed',
  IdentityConsoleSenderLimit: 'senderLimit',
  IdentityConsolePersonLimit: 'personLimit',
  IdentityConsoleMailRefused: 'mailRefused',
  IdentityConsoleApplicationDisabled: 'applicationDisabled',
} as const;

export type Problem =
  | FailureKind
  | (typeof CODES)[keyof typeof CODES]
  | 'down'
  | 'empty'
  | 'emailInvalid'
  | AddressProblem;

/** The typed value itself is wrong. In the other cases the value may be right. */
export const isValueProblem = (problem: Problem) =>
  /^(empty|conflict|requestRejected|emailInvalid|mailRefused|address.+)$/.test(problem);

/** The person signs in again or the result is unknown, so the typed value is still needed. */
export const isOpenEnded = (problem: Problem) =>
  /^(signIn|stale|csrf|expired|uncertain)$/.test(problem);

/**
 * A write that failed with a network error, a timeout, a 5xx or a broken reply is `uncertain`:
 * the server may have saved it. The page never repeats such a write by itself.
 */
export function problemOf(error: unknown, writing = false): Problem {
  const code = (error as { code?: string } | undefined)?.code ?? '';
  if (code in CODES) return CODES[code as keyof typeof CODES];
  return !writing && code === 'IdentityServiceUnavailable' ? 'down' : failureKind(error, writing);
}

/**
 * The fresh sign-in address from the server, or `undefined` if it is not the sign-in endpoint of
 * this site. After the sign-in the person comes back to this page. `place` names the open
 * organization and application, so the page opens them again.
 */
export function freshSignIn(error: unknown, site: string, place: Place): string | undefined {
  try {
    const url = new URL(
      // A sign-out needs the same security check that failed, so only the sign-in helps.
      failureKind(error) === 'csrf'
        ? startLoginUrl(site, '/')
        : (error as { reauthenticationUrl: string }).reauthenticationUrl,
    );
    if (
      url.origin !== new URL(site).origin ||
      !/^\/api\/method\/(sign_in\.start|platform_core\.api\.auth\.start_login)$/.test(url.pathname)
    )
      return undefined;
    const query = new URLSearchParams(Object.entries(place).filter(([, name]) => name)).toString();
    url.searchParams.set('redirect_to', location.pathname + (query && `?${query}`));
    return url.href;
  } catch {
    return undefined;
  }
}
