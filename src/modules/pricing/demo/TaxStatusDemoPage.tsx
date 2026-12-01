/**
 * Tax status demo page. Opens only in the e2e build at `/_demo/tax-status`.
 * The route row is in `src/shell/routes.ts`. `?lang=tr` switches the language.
 * The page shows every status twice: in the page column and in a 260 px side panel.
 */
import { type AppLanguage, LanguageProvider, useLanguage } from '@/app/locale';

import { longQuote, sampleQuote } from '../fixtures';
import { taxMessages } from '../messages';
import { PlanPrice } from '../PlanPrice';
import { TAX_STATUSES } from '../tax-result';
import './demo.css';

const UNIT: Record<AppLanguage, string> = { en: 'per month', tr: 'aylık' };

/**
 * A unit with no break opportunity (no space, no hyphen) that is wider than the 260 px side panel (ProPR P2).
 * The unit comes from plan data, so the card cannot assume it is short.
 */
const LONG_UNIT: Record<AppLanguage, string> = {
  en: 'per_seat_per_month_billed_annually_in_advance',
  tr: 'kullanıcı_başına_aylık_yıllık_peşin_faturalanır',
};

function Cards({ unit, longUnit }: { unit: string; longUnit: string }) {
  return (
    <>
      {TAX_STATUSES.map((status) => (
        <PlanPrice key={status} planName="Plan A" unit={unit} result={sampleQuote(status)} />
      ))}
      {/* A very long amount. The card must not grow wider than its column (ProPR P2). */}
      <div data-testid="tax-demo-long">
        <PlanPrice planName="Plan A" unit={unit} result={longQuote()} />
      </div>
      {/* A long unit with no spaces. It must wrap inside the card too (ProPR P2). */}
      <div data-testid="tax-demo-long-unit">
        <PlanPrice planName="Plan A" unit={longUnit} result={sampleQuote('calculated')} />
      </div>
    </>
  );
}

function Regions() {
  // The provider resolves `tr-TR` to `tr`. The unit uses the same resolved language.
  const language = useLanguage();
  const text = taxMessages[language].demo;
  const unit = UNIT[language];
  const longUnit = LONG_UNIT[language];
  return (
    <div className="tax-demo">
      <section className="tax-demo-area" data-testid="tax-demo-page" aria-label={text.page}>
        <Cards unit={unit} longUnit={longUnit} />
      </section>
      <aside
        className="tax-demo-area tax-demo-panel"
        data-testid="tax-demo-panel"
        aria-label={text.panel}
      >
        <Cards unit={unit} longUnit={longUnit} />
      </aside>
    </div>
  );
}

export default function TaxStatusDemoPage() {
  const lang = new URLSearchParams(window.location.search).get('lang') ?? undefined;
  return (
    <LanguageProvider initialLanguage={lang}>
      <Regions />
    </LanguageProvider>
  );
}
