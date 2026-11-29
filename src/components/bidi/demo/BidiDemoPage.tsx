/**
 * Bidi demo page. It opens only in the e2e build at `/_demo/bidi`.
 * The route line is in `src/shell/routes.ts`.
 *
 * The right-to-left sentence is pseudo text (pseudo locale `qps-plocm`). It is not a translation.
 * The letters only give the sentence a right-to-left direction for the test.
 */
import { CommercialCode, Isolate } from '..';

import './demo.css';

const PSEUDO_RTL = 'qps-plocm';

export default function BidiDemoPage() {
  return (
    <section className="bidi-demo" aria-labelledby="bidi-demo-title">
      {/* ui-text-gate: allow sahip=AJA-3192 neden=Yalnız e2e derlemesinde açılan deneme sayfası, sahte metin çevrilmez */}
      <h1 id="bidi-demo-title">Yazı yönü denemesi</h1>
      {/* ui-text-gate: allow sahip=AJA-3192 neden=Yalnız e2e derlemesinde açılan deneme sayfası, sahte metin çevrilmez */}
      <p>Bu sayfadaki sağdan sola cümle sahte dildir. Gerçek bir çeviri değildir.</p>
      <p dir="rtl" lang={PSEUDO_RTL} data-testid="rtl-sentence">
        {/* ui-text-gate: allow sahip=AJA-3192 neden=Yalnız e2e derlemesinde açılan deneme sayfası, sahte metin çevrilmez */}
        אבג דהו <CommercialCode data-testid="commercial-code">AB-120/XL</CommercialCode> זחט (
        <Isolate dir="ltr" data-testid="negative-value">
          −5
        </Isolate>
        {/* ui-text-gate: allow sahip=AJA-3192 neden=Yalnız e2e derlemesinde açılan deneme sayfası, sahte metin çevrilmez */}
        ) יכל מנס.
      </p>
      <p dir="auto" data-testid="unknown-direction">
        {/* ui-text-gate: allow sahip=AJA-3192 neden=Yalnız e2e derlemesinde açılan deneme sayfası, sahte metin çevrilmez */}
        AB-120/XL
      </p>
    </section>
  );
}
