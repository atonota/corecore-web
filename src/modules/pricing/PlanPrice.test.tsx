import { cleanup, isInaccessible, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { LanguageProvider } from '@/app/locale';

import { SAMPLE_REASON, sampleQuote } from './fixtures';
import { PlanPrice } from './PlanPrice';
import { TAX_STATUSES, type TaxStatus } from './tax-result';

function show(status: TaxStatus, lang = 'en', reason = SAMPLE_REASON[status]) {
  return render(
    <LanguageProvider initialLanguage={lang}>
      <PlanPrice planName="Plan A" unit="per month" result={sampleQuote(status, reason)} />
    </LanguageProvider>,
  );
}

const ZERO = /0[.,]00/;

describe('PlanPrice: tax service is down (AJA-1761, test 1)', () => {
  it('shows no "0.00" or "0,00" in the tax area', () => {
    for (const lang of ['en', 'tr']) {
      const { unmount } = show('service_unavailable', lang);
      const card = screen.getByRole('region', { name: 'Plan A' });
      const tax = within(card).getByTestId('plan-price-tax');
      expect(tax.textContent).not.toMatch(ZERO);
      expect(tax.textContent?.trim()).not.toBe('');
      unmount();
    }
  });

  it('writes the next step', () => {
    show('service_unavailable');
    const step = screen.getByTestId('plan-price-next-step');
    expect(step).toHaveTextContent('Check the price again in a few minutes.');
  });

  it('shows the net price and says it excludes tax', () => {
    show('service_unavailable');
    const price = screen.getByTestId('plan-price-amount');
    expect(price).toHaveTextContent('100.00');
    expect(screen.getByTestId('plan-price-tax')).toHaveTextContent(/excl/i);
  });

  it('a timeout also shows the next step', () => {
    show('service_unavailable', 'en', 'TAX_SERVICE_TIMEOUT');
    expect(screen.getByTestId('plan-price-next-step')).toBeInTheDocument();
    expect(screen.getByTestId('plan-price-tax').textContent).not.toMatch(ZERO);
  });
});

describe('PlanPrice: each tax status has its own text (AJA-1761, test 2)', () => {
  for (const lang of ['en', 'tr']) {
    it(`six statuses give six different texts (${lang})`, () => {
      const texts = TAX_STATUSES.map((status) => {
        const { unmount } = show(status, lang);
        const text = screen.getByTestId('plan-price-tax').textContent ?? '';
        unmount();
        return text;
      });
      expect(texts.every((t) => t.trim().length > 0)).toBe(true);
      expect(new Set(texts).size).toBe(TAX_STATUSES.length);
    });
  }

  it('a screen reader reads the status text and the next step inside the card', () => {
    // Visible text alone is not enough. `aria-hidden` on the text or a parent must fail (ProPR P3).
    for (const [status, text] of [
      ['reverse_charge', /You declare the tax/],
      ['service_unavailable', /Check the price again in a few minutes\./],
    ] as const) {
      const { unmount } = show(status);
      const card = screen.getByRole('region', { name: 'Plan A' });
      expect(isInaccessible(card)).toBe(false);
      const spoken = within(card).getByText(text);
      expect(isInaccessible(spoken)).toBe(false);
      unmount();
    }
  });

  it('the accessibility check fails when the tax text is hidden', () => {
    // Guards the check above. A hidden copy of the same text is not read.
    show('reverse_charge');
    const tax = screen.getByTestId('plan-price-tax');
    tax.setAttribute('aria-hidden', 'true');
    expect(isInaccessible(tax)).toBe(true);
  });

  it('known statuses show the gross price, unknown ones the net price', () => {
    const { unmount } = show('calculated');
    expect(screen.getByTestId('plan-price-amount')).toHaveTextContent('112.34');
    unmount();
    show('not_calculated');
    expect(screen.getByTestId('plan-price-amount')).toHaveTextContent('100.00');
    expect(screen.getByTestId('plan-price-next-step')).toHaveTextContent('Add your tax number.');
  });

  it('each "not calculated" reason gives its own next step', () => {
    const steps = (
      ['TAX_MISSING_BILLING_COUNTRY', 'TAX_UNSUPPORTED_COUNTRY', 'TAX_MISSING_TAX_ID'] as const
    ).map((reason) => {
      const { unmount } = show('not_calculated', 'en', reason);
      const text = screen.getByTestId('plan-price-next-step').textContent;
      unmount();
      return text;
    });
    expect(new Set(steps).size).toBe(3);
  });

  it('known statuses show no next step', () => {
    for (const status of ['calculated', 'zero_rated', 'exempt', 'reverse_charge'] as const) {
      const { unmount } = show(status);
      expect(screen.queryByTestId('plan-price-next-step')).toBeNull();
      unmount();
    }
  });
});

describe('PlanPrice: the language does not change the amount', () => {
  it('en and tr show the same digits', () => {
    const digits = ['en', 'tr'].map((lang) => {
      const { unmount } = show('calculated', lang);
      const text = screen.getByTestId('plan-price-amount').textContent ?? '';
      unmount();
      return text.replace(/\D/g, '');
    });
    expect(digits[0]).toBe('11234');
    expect(digits[1]).toBe(digits[0]);
  });

  it('the default language is British English', () => {
    render(<PlanPrice planName="Plan A" unit="per month" result={sampleQuote('calculated')} />);
    expect(screen.getByTestId('plan-price-amount')).toHaveTextContent('€112.34');
  });
});

/** Two lines with different known statuses. The order of the lines is given. */
function mixedQuote(first: TaxStatus, second: TaxStatus) {
  const a = sampleQuote(first);
  const b = sampleQuote(second);
  return {
    ...a,
    lines: [{ ...a.lines[0]! }, { ...b.lines[0]!, line_id: 'L2' }],
  };
}

describe('PlanPrice: lines with different known statuses (ProPR P2)', () => {
  const pairs = [
    ['exempt', 'reverse_charge'],
    ['zero_rated', 'exempt'],
    ['zero_rated', 'reverse_charge'],
  ] as const;

  for (const [first, second] of pairs) {
    for (const lang of ['en', 'tr']) {
      it(`${first} + ${second} gives the same text in both orders (${lang})`, () => {
        const texts = [mixedQuote(first, second), mixedQuote(second, first)].map((result) => {
          const { unmount } = render(
            <LanguageProvider initialLanguage={lang}>
              <PlanPrice planName="Plan A" unit="per month" result={result} />
            </LanguageProvider>,
          );
          const card = screen.getByTestId('plan-price-mixed');
          const text = within(card).getByTestId('plan-price-tax').textContent ?? '';
          unmount();
          return text;
        });
        expect(texts[1]).toBe(texts[0]);
      });
    }
  }

  it('does not call the whole price exempt or reverse charge', () => {
    show('exempt');
    const exempt = screen.getByTestId('plan-price-tax').textContent;
    cleanup();
    show('reverse_charge');
    const reverse = screen.getByTestId('plan-price-tax').textContent;
    cleanup();
    render(
      <PlanPrice
        planName="Plan A"
        unit="per month"
        result={mixedQuote('exempt', 'reverse_charge')}
      />,
    );
    const text = screen.getByTestId('plan-price-tax').textContent;
    expect(text).not.toBe(exempt);
    expect(text).not.toBe(reverse);
    expect(text?.trim()).not.toBe('');
    expect(screen.queryByTestId('plan-price-next-step')).toBeNull();
  });
});

/** A known-status quote whose totals miss the gross or the tax amount. */
function brokenQuote(status: TaxStatus, missing: { gross?: boolean; tax?: boolean }) {
  const quote = sampleQuote(status);
  return {
    ...quote,
    totals: {
      ...quote.totals,
      gross: missing.gross ? null : quote.totals.gross,
      tax: missing.tax ? null : quote.totals.tax,
    },
  };
}

describe('PlanPrice: price and text come from the same status (ProPR P2)', () => {
  const cases = [
    ['calculated', { gross: true, tax: true }],
    ['calculated', { gross: true }],
    ['calculated', { tax: true }],
    ['exempt', { gross: true }],
  ] as const;

  for (const [status, missing] of cases) {
    for (const lang of ['en', 'tr']) {
      it(`${status} without ${Object.keys(missing).join(' and ')} says tax was not calculated (${lang})`, () => {
        render(
          <LanguageProvider initialLanguage={lang}>
            <PlanPrice planName="Plan A" unit="per month" result={brokenQuote(status, missing)} />
          </LanguageProvider>,
        );
        const card = screen.getByTestId('plan-price-not_calculated');
        expect(card).toHaveAttribute('data-tax-status', 'not_calculated');
        expect(within(card).getByTestId('plan-price-amount').textContent?.replace(/\D/g, '')).toBe(
          '10000',
        );
        const tax = within(card).getByTestId('plan-price-tax').textContent ?? '';
        expect(tax).not.toMatch(/ {2}/);
        expect(tax).not.toMatch(/Includes tax|vergi dahil\./);
        expect(tax).toMatch(lang === 'en' ? /not calculated/ : /hesaplanmadı/);
        expect(within(card).getByTestId('plan-price-next-step').textContent?.trim()).not.toBe('');
      });
    }
  }
});

/** Two lines with unknown statuses. Each line keeps its own reason code. */
function unknownQuote(
  ...parts: (readonly [TaxStatus, NonNullable<Parameters<typeof sampleQuote>[1]>])[]
) {
  const quotes = parts.map(([status, reason]) => sampleQuote(status, reason));
  return {
    ...quotes[0]!,
    lines: quotes.map((quote, index) => ({ ...quote.lines[0]!, line_id: `L${index + 1}` })),
  };
}

function steps(result: ReturnType<typeof unknownQuote>, lang: string) {
  const { unmount } = render(
    <LanguageProvider initialLanguage={lang}>
      <PlanPrice planName="Plan A" unit="per month" result={result} />
    </LanguageProvider>,
  );
  const card = screen.getByRole('region', { name: 'Plan A' });
  const status = card.getAttribute('data-tax-status');
  const texts = within(card)
    .queryAllByTestId('plan-price-next-step')
    .map((step) => step.textContent ?? '');
  unmount();
  return { status, texts };
}

describe('PlanPrice: a service outage does not hide a step the user can do (ProPR P2)', () => {
  const outage = ['service_unavailable', 'TAX_SERVICE_UNAVAILABLE'] as const;
  const missingId = ['not_calculated', 'TAX_MISSING_TAX_ID'] as const;
  const copy = {
    en: ['Add your tax number.', /^Check the price again in a few minutes\./],
    tr: ['Vergi numaranızı ekleyin.', /^Birkaç dakika sonra fiyata yeniden bakın\./],
  } as const;

  for (const lang of ['en', 'tr'] as const) {
    it(`shows both steps in both orders, the user's step first (${lang})`, () => {
      for (const result of [unknownQuote(outage, missingId), unknownQuote(missingId, outage)]) {
        const { status, texts } = steps(result, lang);
        expect(status).toBe('service_unavailable');
        expect(texts).toHaveLength(2);
        expect(texts[0]).toBe(copy[lang][0]);
        expect(texts[1]).toMatch(copy[lang][1]);
      }
    });

    it(`writes the same step only once (${lang})`, () => {
      const timeout = ['service_unavailable', 'TAX_SERVICE_TIMEOUT'] as const;
      expect(steps(unknownQuote(outage, timeout), lang).texts).toHaveLength(1);
      expect(steps(unknownQuote(missingId, missingId), lang).texts).toHaveLength(1);
      expect(steps(unknownQuote(timeout, missingId, outage), lang).texts).toHaveLength(2);
    });

    it(`two different missing data steps keep one order (${lang})`, () => {
      const country = ['not_calculated', 'TAX_MISSING_BILLING_COUNTRY'] as const;
      const a = steps(unknownQuote(country, missingId), lang);
      const b = steps(unknownQuote(missingId, country), lang);
      expect(a.status).toBe('not_calculated');
      expect(a.texts).toHaveLength(2);
      expect(b.texts).toEqual(a.texts);
    });
  }

  it('a screen reader reads every step', () => {
    render(
      <PlanPrice planName="Plan A" unit="per month" result={unknownQuote(outage, missingId)} />,
    );
    const card = screen.getByRole('region', { name: 'Plan A' });
    for (const step of within(card).getAllByTestId('plan-price-next-step')) {
      expect(isInaccessible(step)).toBe(false);
    }
  });
});

describe('PlanPrice: a currency code that is not valid still opens the card (AJA-5333, ProPR P2)', () => {
  /** The same quote with another currency code in every amount. */
  function withCurrency(status: TaxStatus, currency: string) {
    const swap = <T,>(value: T): T =>
      JSON.parse(
        JSON.stringify(value, (key, v: unknown) => (key === 'currency' ? currency : v)),
      ) as T;
    return swap(sampleQuote(status));
  }

  function showWith(status: TaxStatus, currency: string, lang: string) {
    return render(
      <LanguageProvider initialLanguage={lang}>
        <PlanPrice planName="Plan A" unit="per month" result={withCurrency(status, currency)} />
      </LanguageProvider>,
    );
  }

  const copy = {
    en: {
      net: '100.00',
      tax: '12.34',
      gross: '112.34',
      step: 'Check the price again in a few minutes.',
    },
    tr: {
      net: '100,00',
      tax: '12,34',
      gross: '112,34',
      step: 'Birkaç dakika sonra fiyata yeniden bakın.',
    },
  } as const;

  for (const lang of ['en', 'tr'] as const) {
    for (const currency of ['', 'EURO', '12']) {
      it(`shows the status and the next step, currency "${currency}" (${lang})`, () => {
        const { unmount } = showWith('service_unavailable', currency, lang);
        const card = screen.getByRole('region', { name: 'Plan A' });
        expect(within(card).getByTestId('plan-price-tax').textContent?.trim()).not.toBe('');
        expect(within(card).getByTestId('plan-price-next-step')).toHaveTextContent(copy[lang].step);
        // The amount is the server's amount without a currency sign. Nothing is made up.
        expect(within(card).getByTestId('plan-price-amount').textContent).toBe(copy[lang].net);
        unmount();
      });
    }

    it(`shows the gross price and the tax without a currency sign (${lang})`, () => {
      const { unmount } = showWith('calculated', '', lang);
      const card = screen.getByRole('region', { name: 'Plan A' });
      expect(within(card).getByTestId('plan-price-amount').textContent).toBe(copy[lang].gross);
      expect(within(card).getByTestId('plan-price-tax')).toHaveTextContent(copy[lang].tax);
      unmount();
    });
  }

  it('a valid code keeps its currency sign', () => {
    show('service_unavailable');
    expect(screen.getByTestId('plan-price-amount').textContent).toMatch(/€/);
  });
});

describe('PlanPrice: a small amount keeps the digits the server sent (AJA-5333, ProPR P2)', () => {
  /** A calculated quote with the given tax and gross totals. */
  function smallQuote(tax: string, gross: string, currency = 'EUR') {
    const quote = sampleQuote('calculated');
    return {
      ...quote,
      totals: {
        ...quote.totals,
        tax: { value: tax, currency },
        gross: { value: gross, currency },
      },
    };
  }

  function showQuote(result: ReturnType<typeof smallQuote>, lang: string) {
    return render(
      <LanguageProvider initialLanguage={lang}>
        <PlanPrice planName="Plan A" unit="per month" result={result} />
      </LanguageProvider>,
    );
  }

  /** A rounded zero: "0.00" or "0,00" with no digit after it. */
  const ROUNDED_ZERO = /(?<!\d)0[.,]00(?!\d)/;

  const copy = {
    en: { tax: '€0.004', gross: '€100.004', plain: '0.004', padded: '€100.00', half: '€100.50' },
    tr: { tax: '€0,004', gross: '€100,004', plain: '0,004', padded: '€100,00', half: '€100,50' },
  } as const;

  for (const lang of ['en', 'tr'] as const) {
    it(`a tax of "0.004" is not written as zero (${lang})`, () => {
      const { unmount } = showQuote(smallQuote('0.004', '100.004'), lang);
      const card = screen.getByRole('region', { name: 'Plan A' });
      const tax = within(card).getByTestId('plan-price-tax').textContent ?? '';
      expect(tax).toContain(copy[lang].tax);
      expect(tax).not.toMatch(ROUNDED_ZERO);
      expect(within(card).getByTestId('plan-price-amount').textContent).toBe(copy[lang].gross);
      unmount();
    });

    it(`a code that is not valid keeps the small digits too (${lang})`, () => {
      const { unmount } = showQuote(smallQuote('0.004', '100.004', ''), lang);
      const card = screen.getByRole('region', { name: 'Plan A' });
      const tax = within(card).getByTestId('plan-price-tax').textContent ?? '';
      expect(tax).toContain(copy[lang].plain);
      expect(tax).not.toMatch(ROUNDED_ZERO);
      unmount();
    });

    it(`amounts with fewer digits keep the currency's digits (${lang})`, () => {
      for (const [gross, shown] of [
        ['100.00', copy[lang].padded],
        ['100', copy[lang].padded],
        ['100.5', copy[lang].half],
      ] as const) {
        const { unmount } = showQuote(smallQuote('12.34', gross), lang);
        expect(screen.getByTestId('plan-price-amount').textContent).toBe(shown);
        unmount();
      }
    });

    // Intl.NumberFormat keeps a limited count of fraction digits. Older engines keep 20.
    // The card must not round or cut the digits past that limit.
    it(`digits past the 20th decimal place are kept (${lang})`, () => {
      const sep = lang === 'tr' ? ',' : '.';
      for (const [tax, gross] of [
        ['0.000000000000000000001', '100.000000000000000000001'],
        ['0.' + '9'.repeat(120), '100.' + '9'.repeat(120)],
        ['0.' + '0'.repeat(119) + '7', '1234.' + '0'.repeat(119) + '7'],
      ] as const) {
        for (const currency of ['EUR', ''] as const) {
          const { unmount } = showQuote(smallQuote(tax, gross, currency), lang);
          const card = screen.getByRole('region', { name: 'Plan A' });
          const taxText = within(card).getByTestId('plan-price-tax').textContent ?? '';
          const sign = currency ? '€' : '';
          expect(taxText).toContain(sign + tax.replace('.', sep));
          expect(taxText).not.toMatch(ROUNDED_ZERO);
          const amount = within(card).getByTestId('plan-price-amount').textContent ?? '';
          // Group separators are removed. The digits must be the server's digits.
          const group = lang === 'tr' ? /\./g : /,/g;
          expect(amount.replace(group, '')).toBe(sign + gross.replace('.', sep));
          unmount();
        }
      }
    });
  }
});
