import { render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import TaxStatusDemoPage from './TaxStatusDemoPage';

describe('TaxStatusDemoPage: unit follows the resolved language (ProPR P3)', () => {
  afterEach(() => window.history.replaceState(null, '', '/'));

  for (const [lang, unit] of [
    ['tr', 'aylık'],
    ['tr-TR', 'aylık'],
    ['en', 'per month'],
    ['en-GB', 'per month'],
  ] as const) {
    it(`?lang=${lang} shows "${unit}"`, () => {
      window.history.replaceState(null, '', `/_demo/tax-status?lang=${lang}`);
      render(<TaxStatusDemoPage />);
      const page = screen.getByTestId('tax-demo-page');
      for (const el of within(page).getAllByTestId('plan-price-unit')) {
        // The long-unit card shows a long unit with no spaces (ProPR P2). Its language is checked below.
        if (el.closest('[data-testid="tax-demo-long-unit"]')) continue;
        expect(el).toHaveTextContent(unit);
      }
      const longUnit = within(within(page).getByTestId('tax-demo-long-unit')).getByTestId(
        'plan-price-unit',
      );
      expect(longUnit).toHaveTextContent(lang.startsWith('tr') ? 'aylık' : 'per_month');
    });
  }
});
