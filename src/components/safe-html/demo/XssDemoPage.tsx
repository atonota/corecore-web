/**
 * XSS payload demo page (G-145, AJA-6875). It opens at `/_demo/xss` only in the e2e build.
 * The route line is in `src/shell/routes.ts`. The browser test is `tests/e2e/xss.spec.ts`.
 *
 * Every payload goes through `SafeHtml`. The whole set also goes through `PrintPreview`,
 * which opens the document in an empty-`sandbox` frame.
 */
import { PrintPreview } from '../PrintPreview.tsx';
import { SafeHtml } from '../SafeHtml.tsx';
import { XSS_PAYLOADS } from '../xss-payloads.ts';

import './demo.css';

const PRINT_DOCUMENT = `<h2>Fatura</h2><ul>${XSS_PAYLOADS.map(
  (payload) => `<li>${payload.html}</li>`,
).join('')}</ul>`;

export default function XssDemoPage() {
  return (
    <div className="xss-demo">
      {/* ui-text-gate: allow sahip=AJA-6875 neden=e2e-only test page, not shipped */}
      <h1>XSS denemesi</h1>
      <div data-testid="xss-output">
        {/* ui-text-gate: allow sahip=AJA-6875 neden=e2e-only test page, not shipped */}
        <ul aria-label="XSS yükleri" className="xss-demo__list">
          {XSS_PAYLOADS.map((payload) => (
            <li key={payload.id}>
              <SafeHtml html={payload.html} />
            </li>
          ))}
        </ul>
      </div>
      <PrintPreview
        // ui-text-gate: allow sahip=AJA-6875 neden=e2e-only test page, not shipped
        title="Yazdırma önizlemesi"
        html={PRINT_DOCUMENT}
        className="xss-demo__print"
      />
    </div>
  );
}
