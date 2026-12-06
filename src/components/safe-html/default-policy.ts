/**
 * Trusted Types default policy (GV-2, AJA-2283).
 *
 * When plain text that has not passed a policy is written to an HTML sink, the browser asks the `default` policy.
 * This policy allows only text without `<`. Such text cannot create an HTML element.
 * Reason: the antd style library (`rc-util` `updateCSS`) writes CSS text into a `<style>` element
 * with `innerHTML`. This write is safe but counted as a violation in report mode.
 * Text that can create an element is rejected. The browser reports this write, and blocks it in enforce mode.
 * HTML from outside does not pass this policy. That HTML passes the policy of the `SafeHtml` component.
 */

/** Returns plain text that cannot create an element unchanged. Returns `null` for text that can create an element. */
export function allowTextOnlyHtml(input: string): string | null {
  return input.includes('<') ? null : input;
}

interface DefaultPolicyRules {
  createHTML: (input: string) => string | null;
  createScriptURL?: (input: string) => string | null;
}

export interface TrustedTypesTarget {
  trustedTypes?: {
    createPolicy: (name: string, rules: DefaultPolicyRules) => unknown;
    defaultPolicy?: unknown;
  };
}

export interface DefaultPolicyOptions {
  /**
   * Allowed script URLs. The URL must match exactly.
   * For example, `/mockServiceWorker.js` is given when the mock server is on. In production the list is empty.
   */
  scriptUrls?: readonly string[];
}

/**
 * Installs the `default` policy. Returns `true` if it was installed.
 * Does nothing if the browser does not support Trusted Types or the policy already exists.
 * The app calls it once before rendering the first component (`src/main.tsx`).
 */
export function installDefaultTrustedTypesPolicy(
  target: TrustedTypesTarget = globalThis as TrustedTypesTarget,
  options: DefaultPolicyOptions = {},
): boolean {
  const factory = target.trustedTypes;
  if (!factory || factory.defaultPolicy) return false;
  const rules: DefaultPolicyRules = { createHTML: allowTextOnlyHtml };
  const scriptUrls = options.scriptUrls ?? [];
  if (scriptUrls.length > 0) {
    const allowed = new Set(scriptUrls);
    rules.createScriptURL = (input) => (allowed.has(input) ? input : null);
  }
  factory.createPolicy('default', rules);
  return true;
}
