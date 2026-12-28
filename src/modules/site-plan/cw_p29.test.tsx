// CW-P29: payment methods and currency roles by market. The tests were written before the code.
// The server gives the currency roles (CC-P288), the rounded price (CC-P289) and the methods (CC-P290).
// The screen shows them as they come. It never converts, rounds or reorders.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ApiClient } from '@/api';
import { LanguageProvider } from '@/app/locale';

import { ModuleProvider, type ModuleClient } from '../runtime';
import { createPlanMarketClient, PAYMENT_METHODS_PATH } from './payment-methods-client';
import { PlanMarketView } from './PlanMarket';
import type { PlanMarketClient } from './plan-market';
import type { PlanDetailData } from './plan-types';

afterEach(cleanup);

function plan(price: PlanDetailData['price'], id = 'plan-market-a'): PlanDetailData {
  return {
    id,
    name: 'Ekip Plus 10',
    variant: 'Plus 10',
    summary: '10 kullanıcı',
    price,
    tax: 'unknown',
    features: [],
    sample: true,
  };
}

function client(methods: PlanMarketClient['listPaymentMethods']): ModuleClient {
  const planMarket: PlanMarketClient = { listPaymentMethods: methods };
  return { planMarket: () => Promise.resolve(planMarket) };
}

function renderView(props: Parameters<typeof PlanMarketView>[0], moduleClient?: ModuleClient) {
  return render(
    <LanguageProvider initialLanguage="tr">
      <ModuleProvider
        value={{
          tenant: 'example',
          user: 'example-user',
          mode: 'example',
          locale: 'tr',
          ...(moduleClient ? { client: moduleClient } : {}),
        }}
      >
        <PlanMarketView {...props} />
      </ModuleProvider>
    </LanguageProvider>,
  );
}

describe('CW-P29 pazara göre fiyat ve ödeme yöntemi', () => {
  it('CW-P29-A CH pazarında fiyat CHF ile, kesme işaretli binlikle ve noktalı ondalıkla yazılır', async () => {
    renderView(
      {
        market: 'CH',
        formatLocale: 'de-CH',
        plans: [plan({ amount: 1234.5, currency: 'CHF', period: 'month' })],
        selectedId: null,
        onSelect: () => undefined,
      },
      client(async () => ({ market: 'CH', methods: [{ method: 'card', provider: 'fake' }] })),
    );
    const amount = within(screen.getByTestId('plan-price')).getByTestId('plan-display-amount');
    expect(amount.textContent).toMatch(/CHF/);
    // CLDR writes the Swiss thousands mark as ' or ’. The decimal mark is a point.
    expect(amount.textContent).toMatch(/1['’]234\.50/);
    expect(amount).toHaveAttribute('data-currency', 'CHF');
    await screen.findByRole('radio');
  });

  it('CW-P29-A arayüz sunucunun yuvarladığı tutarı yeniden yuvarlamaz', () => {
    renderView({
      market: 'CH',
      formatLocale: 'de-CH',
      plans: [plan({ amount: 1234.567, currency: 'CHF', period: 'month' })],
      selectedId: null,
      onSelect: () => undefined,
    });
    const amount = screen.getByTestId('plan-display-amount');
    expect(amount.textContent).toMatch(/1['’]234\.567/);
  });

  it('CW-P29-B gösterim EUR, fatura TRY ise iki tutar ayrı satırda görünür', () => {
    renderView({
      market: 'DE',
      formatLocale: 'de-DE',
      plans: [
        plan({
          amount: 100,
          currency: 'EUR',
          period: 'month',
          billing: { amount: 4123.45, currency: 'TRY' },
        }),
      ],
      selectedId: null,
      onSelect: () => undefined,
    });
    const display = screen.getByTestId('plan-price');
    const billing = screen.getByTestId('plan-billing-price');
    expect(within(display).getByTestId('plan-display-amount').textContent).toMatch(/€/);
    expect(display.textContent).not.toMatch(/TRY|₺/);
    const billed = within(billing).getByTestId('plan-billing-amount');
    expect(billed).toHaveAttribute('data-currency', 'TRY');
    expect(billed.textContent).toMatch(/4\.123,45/);
    // Two separate lines: two paragraphs, the billing line comes after the display line.
    expect(display.tagName).toBe('P');
    expect(billing.tagName).toBe('P');
    expect(display).not.toContainElement(billing);
    expect(
      display.compareDocumentPosition(billing) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('CW-P29-B fatura para birimi aynıysa ikinci satır yazılmaz', () => {
    renderView({
      market: 'TR',
      formatLocale: 'tr-TR',
      plans: [
        plan({
          amount: 400,
          currency: 'TRY',
          period: 'month',
          billing: { amount: 400, currency: 'TRY' },
        }),
      ],
      selectedId: null,
      onSelect: () => undefined,
    });
    expect(screen.queryByTestId('plan-billing-price')).not.toBeInTheDocument();
  });

  it('CW-P29-C SE pazarında iki yöntem sunucunun sırasıyla görünür', async () => {
    const list = vi.fn<PlanMarketClient['listPaymentMethods']>(async () => ({
      market: 'SE',
      methods: [
        { method: 'swish', provider: 'fake' },
        { method: 'card', provider: 'fake' },
      ],
    }));
    renderView(
      {
        market: 'SE',
        formatLocale: 'sv-SE',
        plans: [plan({ amount: 99, currency: 'SEK', period: 'month' })],
        selectedId: null,
        onSelect: () => undefined,
      },
      client(list),
    );
    const group = await screen.findByRole('radiogroup', { name: 'Ödeme yöntemi' });
    // One named group only: antd's own group adds no second radiogroup.
    expect(screen.getAllByRole('radiogroup')).toHaveLength(1);
    const radios = within(group).getAllByRole('radio');
    expect(radios).toHaveLength(2);
    expect(radios.map((radio) => radio.getAttribute('value'))).toEqual(['swish', 'card']);
    expect(list).toHaveBeenCalledTimes(1);
    expect(list.mock.calls[0]?.[0]).toBe('SE');
  });

  it('CW-P29-C pazar değişince yöntemler yeni pazardan okunur', async () => {
    const list = vi.fn<PlanMarketClient['listPaymentMethods']>(async (market) => ({
      market,
      methods:
        market === 'CH'
          ? [{ method: 'twint', provider: 'fake' }]
          : [
              { method: 'card', provider: 'fake' },
              { method: 'swish', provider: 'fake' },
            ],
    }));
    const props = {
      market: 'CH',
      formatLocale: 'de-CH',
      plans: [plan({ amount: 10, currency: 'CHF', period: 'month' })],
      selectedId: null,
      onSelect: () => undefined,
    };
    const view = renderView(props, client(list));
    await waitFor(() => expect(screen.getAllByRole('radio')).toHaveLength(1));
    view.rerender(
      <LanguageProvider initialLanguage="tr">
        <ModuleProvider
          value={{
            tenant: 'example',
            user: 'example-user',
            mode: 'example',
            locale: 'tr',
            client: client(list),
          }}
        >
          <PlanMarketView {...props} market="SE" formatLocale="sv-SE" />
        </ModuleProvider>
      </LanguageProvider>,
    );
    await waitFor(() =>
      expect(screen.getAllByRole('radio').map((radio) => radio.getAttribute('value'))).toEqual([
        'card',
        'swish',
      ]),
    );
  });

  it('yöntemler okunamazsa yeniden deneme düğmesi listeyi yeniden ister', async () => {
    let calls = 0;
    const list = vi.fn<PlanMarketClient['listPaymentMethods']>(async (market) => {
      calls += 1;
      if (calls === 1) throw new Error('down');
      return { market, methods: [{ method: 'card', provider: 'fake' }] };
    });
    renderView(
      {
        market: 'CH',
        plans: [plan({ amount: 10, currency: 'CHF', period: 'month' })],
        selectedId: null,
        onSelect: () => undefined,
      },
      client(list),
    );
    expect(screen.getByText('Ödeme yöntemleri yükleniyor.')).toBeInTheDocument();
    expect(await screen.findByText(/Ödeme yöntemleri okunamadı/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Yeniden dene' }));
    // The button leaves the screen; keyboard focus stays in the section.
    expect(screen.getByRole('heading', { name: 'Ödeme yöntemi' })).toHaveFocus();
    expect(await screen.findByRole('radio')).toHaveAttribute('value', 'card');
    expect(list).toHaveBeenCalledTimes(2);
  });

  it('fatura satırı da dönemi yazar', () => {
    renderView({
      market: 'DE',
      formatLocale: 'de-DE',
      plans: [
        plan({
          amount: 100,
          currency: 'EUR',
          period: 'month',
          billing: { amount: 4123.45, currency: 'TRY' },
        }),
      ],
      selectedId: null,
      onSelect: () => undefined,
    });
    expect(screen.getByTestId('plan-billing-price')).toHaveTextContent(/aylık$/);
  });

  it('kapalı pazarda yöntem listesi yerine açık bir ileti görünür', async () => {
    renderView(
      {
        market: 'XX',
        plans: [plan({ amount: 10, currency: 'EUR', period: 'month' })],
        selectedId: null,
        onSelect: () => undefined,
      },
      client(async () => ({ market: 'XX', methods: [] })),
    );
    expect(await screen.findByText('Bu pazarda açık ödeme yöntemi yok.')).toBeVisible();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  });
});

describe('CW-P29 ödeme yöntemi istemcisi', () => {
  it('sunucuya pazar kodunu gönderir ve sırayı korur, bozuk satırı atar', async () => {
    const requestDocument = vi.fn(async () => ({
      ok: true as const,
      status: 200,
      etag: undefined,
      body: {
        message: {
          market: 'SE',
          methods: [
            { method: 'swish', provider: 'fake' },
            { method: 42, provider: 'fake' },
            { method: 'card', provider: 'fake' },
          ],
        },
      },
    }));
    const api = { requestDocument } as unknown as ApiClient;
    const controller = new AbortController();
    const result = await createPlanMarketClient(api).listPaymentMethods('SE', {
      signal: controller.signal,
    });
    expect(requestDocument).toHaveBeenCalledWith({
      method: 'POST',
      path: PAYMENT_METHODS_PATH,
      body: { market: 'SE' },
      signal: controller.signal,
    });
    expect(PAYMENT_METHODS_PATH).toBe('/api/method/billing.payment_methods');
    expect(result).toEqual({
      market: 'SE',
      methods: [
        { method: 'swish', provider: 'fake' },
        { method: 'card', provider: 'fake' },
      ],
    });
  });
});
