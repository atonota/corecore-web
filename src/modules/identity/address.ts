/**
 * Checks a return address before it is sent, so the person learns the reason at once.
 * It follows `validate_redirect_uri` of the identity service. The service has the last word.
 */
import { foldCode } from '@/app/locale/code';

const LABEL = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?';
/** Host with at least two labels. */
const HOST = new RegExp(`^(?:${LABEL}\\.)+(${LABEL})$`);
/** The e-mail rule of the service (`team.py`). It is used on lower-case text. */
const EMAIL = new RegExp(`^[a-z0-9.!#$%&'*+/=?^_\`{|}~-]{1,64}@${LABEL}(?:\\.${LABEL})+$`);

export type AddressProblem =
  | 'addressHttps'
  | 'addressLocalhost'
  | 'addressPath'
  | 'addressMark'
  | 'addressCase'
  | 'addressIp'
  | 'addressPort'
  | 'addressInvalid'
  | 'addressLimit'
  | 'addressKnown';

export function addressProblem(value: string): AddressProblem | undefined {
  if (/^https?:\/\/localhost(?![\w.-])/i.test(value)) return 'addressLocalhost';
  if (!value.startsWith('https://')) return 'addressHttps';
  if (/[#*]|%2a/i.test(value)) return 'addressMark';
  const [, site = '', path = '', query] = /^https:\/\/([^/?]*)([^?]*)(\?.*)?$/.exec(value) ?? [];
  const [, host = '', port] = /^([^:]*)(?::(.*))?$/.exec(site) ?? [];
  if (!site.includes('@')) {
    if (/[A-Z]/.test(site)) return 'addressCase';
    if (site.startsWith('[') || /^\d+(\.\d+)+$/.test(host)) return 'addressIp';
    if (port !== undefined && (!/^[1-9]\d*$/.test(port) || port === '443' || Number(port) > 65535))
      return 'addressPort';
    if (site && !path) return 'addressPath';
  }
  const [, last = ''] = HOST.exec(host) ?? [];
  return !last ||
    site.includes('@') ||
    host.length > 253 ||
    /^\d+$/.test(last) ||
    value.length > 2048 ||
    /[^\x21-\x7e]|\\/.test(value) ||
    // An empty query is not kept as it was written.
    query === '?' ||
    path.split('/').some((part) => part === '.' || part === '..' || /%2e/i.test(part))
    ? 'addressInvalid'
    : undefined;
}

/** The service keeps at most 50 addresses. A saved address needs no second request. */
export function newAddressProblem(value: string, saved: string[] = []): AddressProblem | undefined {
  if (saved.includes(value)) return 'addressKnown';
  return addressProblem(value) ?? (saved.length >= 50 ? 'addressLimit' : undefined);
}

/** Checks an e-mail address like the service does. The service has the last word. */
export function emailProblem(value: string): 'emailInvalid' | undefined {
  const email = foldCode(value);
  return email.length > 254 || !EMAIL.test(email) || email.includes('..')
    ? 'emailInvalid'
    : undefined;
}

/** The page of the identity service where an invited person accepts. */
export function acceptAddress(service: string): string {
  const url = new URL(service);
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}/idpass-invitations`;
}
