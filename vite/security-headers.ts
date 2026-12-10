/**
 * Security headers for front-end responses (GV-2 and GV-6, AJA-2283).
 *
 * Trusted Types starts in report-only mode. The browser does not block plain text sent to an HTML sink.
 * It only reports the violation. Once violations are cleared, the header becomes enforced as `Content-Security-Policy`.
 *
 * The condition for the switch to enforced mode is written in
 * `docs/guvenlik/trusted-types-zorunlu-kip.md` (G-145, AJA-6875).
 *
 * The Vite dev and preview servers send this header. In production, the layer that serves the panel must
 * send the same header too. That layer is outside this repository.
 */
export const SECURITY_HEADERS: Readonly<Record<string, string>> = Object.freeze({
  'Content-Security-Policy-Report-Only': "require-trusted-types-for 'script'",
});
