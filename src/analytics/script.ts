/**
 * Loads and removes vendor scripts. A script is added only by an adapter after consent.
 * Trusted Types: the address passes the `atonota-olcum` policy. Only an `https://` address or a
 * same-origin path is accepted. The CSP nonce reaches the element through `installCspNonce`.
 */
import type { VendorId } from './consent';

export const VENDOR_SCRIPT_ATTR = 'data-olcum-saticisi';

interface ScriptUrlPolicy {
  createScriptURL(input: string): unknown;
}
let policy: ScriptUrlPolicy | null | undefined;

function allowed(url: string): boolean {
  return url.startsWith('https://') || (url.startsWith('/') && !url.startsWith('//'));
}

function scriptUrlPolicy(): ScriptUrlPolicy | null {
  if (policy !== undefined) return policy;
  const factory = (
    globalThis as {
      trustedTypes?: {
        createPolicy(name: string, rules: { createScriptURL(u: string): string }): ScriptUrlPolicy;
      };
    }
  ).trustedTypes;
  policy = factory
    ? factory.createPolicy('atonota-olcum', {
        createScriptURL: (u) => {
          if (!allowed(u)) throw new TypeError(`Ölçüm betiği adresi reddedildi: ${u}`);
          return u;
        },
      })
    : null;
  return policy;
}

export function loadVendorScript(doc: Document, vendor: VendorId, url: string): void {
  if (!allowed(url)) throw new TypeError(`Ölçüm betiği adresi reddedildi: ${url}`);
  const script = doc.createElement('script');
  script.async = true;
  script.setAttribute(VENDOR_SCRIPT_ATTR, vendor);
  const p = scriptUrlPolicy();
  (script as { src: unknown }).src = p ? p.createScriptURL(url) : url;
  doc.head.append(script);
}

export function removeVendorScripts(doc: Document, vendor: VendorId): void {
  doc.head.querySelectorAll(`script[${VENDOR_SCRIPT_ATTR}="${vendor}"]`).forEach((s) => s.remove());
}

/** Deletes the vendor's first-party cookies. Example prefixes: `_ga`, `_ym`. */
export function clearVendorCookies(doc: Document, prefixes: readonly string[]): void {
  const host = doc.location?.hostname ?? '';
  const parts = host.split('.');
  const domains = [''];
  for (let i = 0; i < parts.length - 1; i += 1)
    domains.push(`; domain=.${parts.slice(i).join('.')}`);
  for (const pair of doc.cookie.split(';')) {
    const name = pair.split('=')[0]?.trim() ?? '';
    if (!prefixes.some((p) => name.startsWith(p))) continue;
    for (const domain of domains) {
      doc.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${domain}`;
    }
  }
}
