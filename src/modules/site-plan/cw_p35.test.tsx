// CW-P35 (G-96): the "Site and plan" page shows real plan data from the Press contract.
// The test calls the page through the module client, as the product does. A stand-in answers for
// Press. No real payment is taken and no live system is reached.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { idempotencyKeyName, type ApiClient } from '@/api';
import { LanguageProvider } from '@/app/locale';

import { createModuleClient } from '../client';
import { ModuleProvider, type ModuleEnvironment } from '../runtime';
import { readPlanLiveConfig } from './live-config';
import SitePlanPage from './Page';
import { SUBSCRIPTION_PATHS } from './subscription-client';
import { parseCheckoutStart, parsePanelPlans, previewPlanChange } from './subscription';

const PRESS = 'https://press.example.test';

// jsdom has no Web Locks. One tab needs no real lock, so the stand-in runs the work at once.
beforeAll(() => {
  if (!('locks' in navigator)) {
    Object.defineProperty(navigator, 'locks', {
      configurable: true,
      value: { request: (_name: string, work: () => unknown) => Promise.resolve().then(work) },
    });
  }
});
beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

interface Answers {
  checkout?: 'SUCCESS' | 'Failed' | 'Pending' | 'Review';
  start?: 'Pending' | 'SUCCESS';
  /** Number of `get_subscription_info` answers before every later one fails. */
  infoReads?: number;
  /** Numbers of the `get_subscription_info` answers that fail. The first read is number 1. */
  failReads?: number[];
  /** Answer of a failed `get_subscription_info` read. The default is a 502. */
  readError?: { status: number; body?: unknown };
  /** Error answers of `start_plan_checkout` in order. `0` is a lost answer. Later calls succeed. */
  startErrors?: number[];
  /** HTTP status of `get_checkout_status` instead of an answer. */
  statusError?: number;
  /** Current plan of `get_subscription_info`. */
  plan?: string;
}

/** Stand-in access path. The real one adds the app key and the Press CSRF token. */
const ACCESS = { secretKey: () => 'test-app-key', csrfToken: () => 'test-csrf' };
const TERMS = {
  distanceSales: 'https://press.example.test/terms/distance-sales',
  preliminaryInformation: 'https://press.example.test/terms/preliminary',
  privacyNotice: 'https://press.example.test/terms/privacy',
};

/** A stand-in for Press. It answers with Frappe's `{ message }` envelope. */
function pressFetch({
  checkout = 'SUCCESS',
  start = 'Pending',
  infoReads = Infinity,
  failReads = [],
  readError = { status: 502 },
  startErrors = [],
  statusError,
  plan: initialPlan = 'press-tr-starter',
}: Answers = {}) {
  let reads = 0;
  let plan = initialPlan;
  let answer = checkout;
  const errors = [...startErrors];
  let renew = true;
  const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(input)).pathname;
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
    const reply = (message: unknown) =>
      new Response(JSON.stringify({ message }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    switch (path) {
      case SUBSCRIPTION_PATHS.plans:
        return reply([
          { name: 'press-tr-starter', currency: 'TRY', price: null, price_try: 499 },
          { name: 'press-tr-business', currency: 'TRY', price: null, price_try: 1499 },
          { name: 'broken', currency: 'TRY', price: null, price_try: null },
          // A plan without a customer name is not shown. Its internal identity never shows.
          { name: 'press-tr-internal', currency: 'TRY', price: null, price_try: 9 },
        ]);
      case SUBSCRIPTION_PATHS.info:
        reads += 1;
        if (reads > infoReads || failReads.includes(reads))
          return new Response(JSON.stringify(readError.body ?? {}), { status: readError.status });
        return reply({
          subscription: 'SUB-0001',
          site: 'example.site',
          plan,
          enabled: 1,
          period_end: '2027-01-26',
          renew,
        });
      case SUBSCRIPTION_PATHS.stopRenewal:
        renew = false;
        return reply({ renew: false, period_end: '2027-01-26' });
      case SUBSCRIPTION_PATHS.startCheckout: {
        const error = errors.shift();
        if (error === 0) throw new TypeError('lost');
        if (error) return new Response('{}', { status: error });
        return reply({
          conversation_id: 'PTR-PAY-0001',
          token: 'form-token',
          payment_page_url: 'https://pay.example.test/form',
          status: start,
        });
      }
      case SUBSCRIPTION_PATHS.checkoutStatus:
        if (statusError) return new Response('{}', { status: statusError });
        if (answer === 'SUCCESS') plan = 'press-tr-business';
        return reply({
          conversation_id: body['conversation_id'],
          status: answer,
          plan: 'press-tr-business',
          amount: '1499.00',
          currency: 'TRY',
        });
      default:
        return new Response('{}', { status: 404 });
    }
  });
  // Another tab or Press changes the state between two answers.
  return Object.assign(fetch, {
    setPlan: (next: string) => (plan = next),
    setCheckout: (next: typeof answer) => (answer = next),
  });
}

type PressFetch = ReturnType<typeof pressFetch>;

const calls = (fetch: PressFetch, path: string) =>
  fetch.mock.calls.filter(([url]) => new URL(String(url)).pathname === path);

function env(fetch: PressFetch, extra: Partial<ModuleEnvironment> = {}): ModuleEnvironment {
  return {
    tenant: 'example-site',
    user: 'example-user',
    mode: 'live',
    locale: 'en',
    profile: { fullName: 'Example Person', roles: ['Tenant Admin'] },
    client: createModuleClient({} as ApiClient, {
      plans: { origin: PRESS, access: ACCESS, terms: TERMS },
      fetch,
    }),
    ...extra,
  };
}

const page = (environment: ModuleEnvironment) => (
  <LanguageProvider initialLanguage="en">
    <ModuleProvider value={environment}>
      <SitePlanPage />
    </ModuleProvider>
  </LanguageProvider>
);

const renderPage = (environment: ModuleEnvironment) => render(page(environment));

async function choose(name: string) {
  const card = await screen.findByRole('article', { name });
  fireEvent.click(within(card).getByRole('button', { name: /Choose this plan/ }));
  return screen.findByRole('region', { name: 'Plan change preview' });
}

async function openPreview(fetch: PressFetch, extra: Partial<ModuleEnvironment> = {}) {
  renderPage(env(fetch, extra));
  const card = await screen.findByRole('article', { name: 'Business' });
  fireEvent.click(within(card).getByRole('button', { name: /Choose this plan/ }));
  return screen.findByRole('region', { name: 'Plan change preview' });
}

describe('CW-P35 live setting', () => {
  it('is off by default and the page sends no request', async () => {
    expect(readPlanLiveConfig({})).toBeUndefined();
    expect(readPlanLiveConfig({ VITE_SITE_MANAGER_URL: PRESS })).toBeUndefined();
    // Without an access path that gives the app key and the CSRF token the setting stays off.
    expect(
      readPlanLiveConfig({ VITE_PLAN_LIVE: 'on', VITE_SITE_MANAGER_URL: PRESS }),
    ).toBeUndefined();
    expect(
      readPlanLiveConfig(
        { VITE_PLAN_LIVE: 'on', VITE_SITE_MANAGER_URL: PRESS },
        { access: ACCESS },
      ),
    ).toEqual({ origin: PRESS, access: ACCESS, terms: null });
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const client = createModuleClient({} as ApiClient, { plans: readPlanLiveConfig({}) });
    expect(client.subscription).toBeUndefined();
    renderPage({ ...env(pressFetch()), client });
    expect(
      await screen.findByText('Plans are not connected yet. No request is sent.'),
    ).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('CW-P35 plans and the current subscription', () => {
  it('lists the plans of get_panel_plans and the plan and renewal date of get_subscription_info', async () => {
    const fetch = pressFetch();
    renderPage(env(fetch));
    expect(await screen.findByRole('article', { name: 'Starter' })).toBeInTheDocument();
    expect(screen.getByRole('article', { name: 'Business' })).toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(2);
    expect(document.body.textContent).not.toMatch(/press-tr-/);
    // A row without a price is dropped. The screen never guesses an amount.
    expect(screen.queryByRole('article', { name: 'broken' })).not.toBeInTheDocument();
    const current = screen.getByRole('region', { name: 'Current subscription' });
    expect(within(current).getByText(/^Starter · .*499\.00 per month$/)).toBeInTheDocument();
    expect(within(current).getByText('26 January 2027')).toBeInTheDocument();
    expect(within(current).getByText('The plan renews after this day.')).toBeInTheDocument();
    expect(calls(fetch, SUBSCRIPTION_PATHS.plans)[0]?.[1]).toMatchObject({
      method: 'GET',
      credentials: 'include',
    });
  });

  it('parses only safe rows and only an https payment page', () => {
    expect(parsePanelPlans([{ name: 'a', currency: 'TRY', price: 10, price_try: 99 }])).toEqual([
      { id: 'a', amount: 10, currency: 'TRY' },
    ]);
    expect(
      parseCheckoutStart({
        conversation_id: 'x',
        token: 't',
        payment_page_url: 'javascript:alert(1)',
        status: 'Pending',
      }).paymentPageUrl,
    ).toBeNull();
    const plans = parsePanelPlans([
      { name: 'a', currency: 'TRY', price_try: 0.1 },
      { name: 'b', currency: 'TRY', price_try: 0.3 },
    ]);
    const info = { subscription: null, plan: 'a', periodEnd: null, renews: null };
    expect(previewPlanChange(plans, info, 'b')?.difference).toBe(0.2);
  });
});

describe('CW-P35-A plan change', () => {
  it('shows the preview first and sends no request without confirmation', async () => {
    const fetch = pressFetch();
    const preview = await openPreview(fetch);
    const facts = (label: string) =>
      within(preview).getByText(label, { selector: 'dt' }).nextElementSibling?.textContent ?? '';
    expect(facts('Current plan')).toMatch(/^Starter · .*499\.00 per month$/);
    expect(facts('New plan')).toMatch(/^Business · .*1,499\.00 per month$/);
    expect(facts('Price difference')).toMatch(/\+.*1,000\.00/);
    expect(facts('Current period ends')).toBe('26 January 2027');
    expect(calls(fetch, SUBSCRIPTION_PATHS.startCheckout)).toHaveLength(0);
    // The confirm button stays closed until the contract box is ticked.
    const confirm = within(preview).getByRole('button', { name: 'Confirm and start payment' });
    expect(confirm).toBeDisabled();
    fireEvent.click(confirm);
    expect(calls(fetch, SUBSCRIPTION_PATHS.startCheckout)).toHaveLength(0);
    // The panel never asks for card data.
    expect(within(preview).queryByLabelText(/card number/i)).not.toBeInTheDocument();
  });

  it('after confirmation sends one checkout request with an idempotency key', async () => {
    const fetch = pressFetch();
    const preview = await openPreview(fetch);
    fireEvent.click(within(preview).getByRole('checkbox'));
    const confirm = within(preview).getByRole('button', { name: 'Confirm and start payment' });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await screen.findByText('The payment is confirmed. Your plan is now Business.');
    const started = calls(fetch, SUBSCRIPTION_PATHS.startCheckout);
    expect(started).toHaveLength(1);
    const init = started[0]?.[1];
    const headers = init?.headers as Record<string, string>;
    expect(headers['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/);
    expect(JSON.parse(String(init?.body))).toEqual({
      plan: 'press-tr-business',
      terms_accepted: true,
      store_card: false,
    });
    expect(calls(fetch, SUBSCRIPTION_PATHS.checkoutStatus)).toHaveLength(1);
    const current = screen.getByRole('region', { name: 'Current subscription' });
    await waitFor(() => expect(within(current).getByText(/^Business · /)).toBeInTheDocument());
  });

  it.each(['Pending', 'Review'] as const)('blocks another checkout during %s', async (checkout) => {
    const fetch = pressFetch({ checkout });
    const preview = await openPreview(fetch);
    fireEvent.click(within(preview).getByRole('checkbox'));
    const confirm = () =>
      within(preview).queryByRole('button', { name: 'Confirm and start payment' });
    fireEvent.click(within(preview).getByRole('button', { name: 'Confirm and start payment' }));
    await waitFor(() => expect(calls(fetch, SUBSCRIPTION_PATHS.checkoutStatus)).toHaveLength(1));
    expect(confirm()).not.toBeInTheDocument();
    if (checkout === 'Pending') {
      fireEvent.click(await screen.findByRole('button', { name: 'Check payment status' }));
      await waitFor(() => expect(calls(fetch, SUBSCRIPTION_PATHS.checkoutStatus)).toHaveLength(2));
    }
    expect(calls(fetch, SUBSCRIPTION_PATHS.startCheckout)).toHaveLength(1);
  });

  it('checks a settled checkout replay and refreshes the current subscription', async () => {
    const fetch = pressFetch({ start: 'SUCCESS' });
    const preview = await openPreview(fetch);
    fireEvent.click(within(preview).getByRole('checkbox'));
    fireEvent.click(within(preview).getByRole('button', { name: 'Confirm and start payment' }));
    const current = screen.getByRole('region', { name: 'Current subscription' });
    expect(await within(current).findByText(/^Business · /)).toBeInTheDocument();
    expect(calls(fetch, SUBSCRIPTION_PATHS.checkoutStatus)).toHaveLength(1);
    expect(calls(fetch, SUBSCRIPTION_PATHS.startCheckout)).toHaveLength(1);
  });

  it('keeps the idempotency key inside the tenant', async () => {
    const fetch = pressFetch();
    const preview = await openPreview(fetch, { tenant: 'tenant-a' });
    const names: string[] = [];
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
      this: Storage,
      name: string,
    ) {
      names.push(name);
    });
    fireEvent.click(within(preview).getByRole('checkbox'));
    fireEvent.click(within(preview).getByRole('button', { name: 'Confirm and start payment' }));
    await waitFor(() => expect(setItem).toHaveBeenCalled());
    await waitFor(() => expect(names).toHaveLength(2));
    // The idempotency key and the waiting payment are both kept inside the tenant.
    expect(names).toEqual([
      idempotencyKeyName('tenant-a', 'plan-checkout', 'press-tr-business'),
      'atonota.plan-payment:tenant-a',
    ]);
  });

  it('a read-only role sees the preview but has no confirm and no stop button', async () => {
    const fetch = pressFetch();
    const preview = await openPreview(fetch, {
      profile: { fullName: 'Example Person', roles: ['Tenant Admin Assistant'] },
    });
    expect(
      within(preview).queryByRole('button', { name: 'Confirm and start payment' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Stop renewal' })).not.toBeInTheDocument();
  });
});

describe('CW-P35-B failed payment', () => {
  it('writes the error and does not show the plan as changed', async () => {
    const fetch = pressFetch({ checkout: 'Failed' });
    const preview = await openPreview(fetch);
    fireEvent.click(within(preview).getByRole('checkbox'));
    fireEvent.click(within(preview).getByRole('button', { name: 'Confirm and start payment' }));
    expect(
      await screen.findByText('The payment failed. Your plan has not changed. You can try again.'),
    ).toBeInTheDocument();
    const current = screen.getByRole('region', { name: 'Current subscription' });
    expect(within(current).getByText(/^Starter · /)).toBeInTheDocument();
    expect(within(current).queryByText(/Business/)).not.toBeInTheDocument();
  });
});

describe('CW-P35-C stop renewal', () => {
  it('asks for confirmation first, then shows the end date of the subscription', async () => {
    const fetch = pressFetch();
    renderPage(env(fetch));
    fireEvent.click(await screen.findByRole('button', { name: 'Stop renewal' }));
    expect(calls(fetch, SUBSCRIPTION_PATHS.stopRenewal)).toHaveLength(0);
    const confirm = screen.getByRole('group', { name: 'Stop the renewal?' });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Confirm stop' }));
    expect(
      await screen.findByText('Your subscription ends on 26 January 2027.'),
    ).toBeInTheDocument();
    const stopped = calls(fetch, SUBSCRIPTION_PATHS.stopRenewal);
    expect(stopped).toHaveLength(1);
    expect(JSON.parse(String(stopped[0]?.[1]?.body))).toEqual({ subscription: 'SUB-0001' });
    expect(screen.queryByRole('button', { name: 'Stop renewal' })).not.toBeInTheDocument();
  });

  it('cancel sends nothing', async () => {
    const fetch = pressFetch();
    renderPage(env(fetch));
    fireEvent.click(await screen.findByRole('button', { name: 'Stop renewal' }));
    const confirm = screen.getByRole('group', { name: 'Stop the renewal?' });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('group', { name: 'Stop the renewal?' })).not.toBeInTheDocument();
    expect(calls(fetch, SUBSCRIPTION_PATHS.stopRenewal)).toHaveLength(0);
  });
});

describe('CW-P35-D language', () => {
  it('formats the price and the date with the ru-RU tag', async () => {
    const tag = ['ru', 'RU'].join('-');
    renderPage(env(pressFetch(), { languageTag: tag }));
    const current = await screen.findByRole('region', { name: 'Current subscription' });
    const date = new Intl.DateTimeFormat(tag, { dateStyle: 'long', timeZone: 'UTC' }).format(
      Date.UTC(2027, 0, 26),
    );
    // Testing Library writes every space of the page as a plain space.
    const plain = (value: string) => value.replace(/\s+/g, ' ');
    expect(within(current).getByText(plain(date))).toBeInTheDocument();
    const price = new Intl.NumberFormat(tag, { style: 'currency', currency: 'TRY' }).format(499);
    expect(within(current).getByText(`Starter · ${plain(price)} per month`)).toBeInTheDocument();
  });
});

const CONFIRM = { name: 'Confirm and start payment' } as const;

async function startPending(fetch: PressFetch) {
  const preview = await openPreview(fetch);
  fireEvent.click(within(preview).getByRole('checkbox'));
  fireEvent.click(within(preview).getByRole('button', CONFIRM));
  await waitFor(() => expect(calls(fetch, SUBSCRIPTION_PATHS.checkoutStatus)).toHaveLength(1));
  return preview;
}

describe('CW-P35 a waiting payment blocks every new payment', () => {
  it('after cancel the same plan has no confirm button', async () => {
    const fetch = pressFetch({ checkout: 'Pending' });
    const preview = await startPending(fetch);
    fireEvent.click(within(preview).getByRole('button', { name: 'Cancel' }));
    const again = await choose('Business');
    expect(within(again).queryByRole('button', CONFIRM)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Check payment status' })).toBeInTheDocument();
    expect(calls(fetch, SUBSCRIPTION_PATHS.startCheckout)).toHaveLength(1);
  });

  it('another plan has no confirm button', async () => {
    const fetch = pressFetch({ checkout: 'Pending' });
    await startPending(fetch);
    const other = await choose('Starter');
    expect(within(other).queryByRole('button', CONFIRM)).not.toBeInTheDocument();
    expect(calls(fetch, SUBSCRIPTION_PATHS.startCheckout)).toHaveLength(1);
  });

  it('after a reload the waiting payment comes back and can be checked', async () => {
    const fetch = pressFetch({ checkout: 'Pending' });
    await startPending(fetch);
    cleanup();
    renderPage(env(fetch));
    expect(await screen.findByRole('button', { name: 'Check payment status' })).toBeInTheDocument();
    // The page reads the status again by itself after the reload.
    await waitFor(() => expect(calls(fetch, SUBSCRIPTION_PATHS.checkoutStatus)).toHaveLength(2));
    const preview = await choose('Business');
    expect(within(preview).queryByRole('button', CONFIRM)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Check payment status' }));
    await waitFor(() => expect(calls(fetch, SUBSCRIPTION_PATHS.checkoutStatus)).toHaveLength(3));
    // The same answer is announced too.
    expect(await screen.findByText('Status checked. The payment still waits.')).toBeInTheDocument();
    expect(calls(fetch, SUBSCRIPTION_PATHS.startCheckout)).toHaveLength(1);
  });

  it('a failed payment opens the payment again after a reload', async () => {
    const fetch = pressFetch({ checkout: 'Failed' });
    await startPending(fetch);
    cleanup();
    renderPage(env(fetch));
    const preview = await choose('Business');
    expect(within(preview).getByRole('button', CONFIRM)).toBeInTheDocument();
  });
});

describe('CW-P35 contract texts', () => {
  it('links the three contract texts', async () => {
    const preview = await openPreview(pressFetch());
    const links = within(preview).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      TERMS.distanceSales,
      TERMS.preliminaryInformation,
      TERMS.privacyNotice,
    ]);
    expect(within(preview).getByRole('link', { name: 'Distance sales contract' })).toHaveAttribute(
      'target',
      '_blank',
    );
  });

  it('closes the payment without the addresses', async () => {
    const fetch = pressFetch();
    renderPage({
      ...env(fetch),
      client: createModuleClient({} as ApiClient, {
        plans: { origin: PRESS, access: ACCESS, terms: null },
        fetch,
      }),
    });
    const preview = await choose('Business');
    expect(within(preview).queryByRole('checkbox')).not.toBeInTheDocument();
    expect(within(preview).queryByRole('button', CONFIRM)).not.toBeInTheDocument();
    expect(
      within(preview).getByText('Contract texts are missing. Payment is closed.'),
    ).toBeInTheDocument();
    expect(calls(fetch, SUBSCRIPTION_PATHS.startCheckout)).toHaveLength(0);
  });
});

describe('CW-P35 access path', () => {
  it('sends the app key and the CSRF token of the contract', async () => {
    const fetch = pressFetch();
    const preview = await openPreview(fetch);
    const info = calls(fetch, SUBSCRIPTION_PATHS.info)[0]?.[1];
    expect(JSON.parse(String(info?.body))).toEqual({ secret_key: 'test-app-key' });
    fireEvent.click(within(preview).getByRole('checkbox'));
    fireEvent.click(within(preview).getByRole('button', CONFIRM));
    await waitFor(() => expect(calls(fetch, SUBSCRIPTION_PATHS.checkoutStatus)).toHaveLength(1));
    for (const path of [SUBSCRIPTION_PATHS.startCheckout, SUBSCRIPTION_PATHS.checkoutStatus]) {
      const headers = calls(fetch, path)[0]?.[1]?.headers as Record<string, string>;
      expect(headers['X-Frappe-CSRF-Token']).toBe('test-csrf');
    }
  });

  it('sends nothing when the access path gives no key', async () => {
    const fetch = pressFetch();
    const access = { secretKey: () => undefined, csrfToken: () => undefined };
    renderPage({
      ...env(fetch),
      client: createModuleClient({} as ApiClient, {
        plans: { origin: PRESS, access, terms: TERMS },
        fetch,
      }),
    });
    expect(await screen.findByText('Plans could not be loaded.')).toBeInTheDocument();
    expect(calls(fetch, SUBSCRIPTION_PATHS.info)).toHaveLength(0);
  });
});

describe('CW-P35 success and focus', () => {
  it('keeps the success message when the next subscription read fails', async () => {
    // The first read loads the page and the second one comes before the payment starts.
    const fetch = pressFetch({ infoReads: 2 });
    const preview = await openPreview(fetch);
    fireEvent.click(within(preview).getByRole('checkbox'));
    fireEvent.click(within(preview).getByRole('button', CONFIRM));
    expect(
      await screen.findByText('The payment is confirmed. Your plan is now Business.'),
    ).toBeInTheDocument();
    // The confirmed plan shows although the second read failed.
    const current = screen.getByRole('region', { name: 'Current subscription' });
    expect(await within(current).findByText(/^Business · /)).toBeInTheDocument();
    expect(
      screen.getByText('The payment is confirmed. Your plan is now Business.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('The payment status could not be read.')).not.toBeInTheDocument();
  });

  it('moves the focus to the preview title and back to the chosen card', async () => {
    const preview = await openPreview(pressFetch());
    const title = within(preview).getByRole('heading', { name: 'Plan change preview' });
    await waitFor(() => expect(title).toHaveFocus());
    fireEvent.click(within(preview).getByRole('button', { name: 'Cancel' }));
    const card = screen.getByRole('article', { name: 'Business' });
    await waitFor(() =>
      expect(within(card).getByRole('button', { name: /Choose this plan/ })).toHaveFocus(),
    );
  });
});

const PAYMENT_KEY = 'atonota.plan-payment:example-site';
const WAITING = JSON.stringify({
  plan: 'press-tr-starter',
  status: 'Pending',
  conversation_id: 'PTR-PAY-OTHER',
  payment_page_url: null,
});

describe('CW-P35 second tab', () => {
  it('hides the confirm button when another tab starts a payment', async () => {
    const preview = await openPreview(pressFetch({ checkout: 'Pending' }));
    fireEvent.click(within(preview).getByRole('checkbox'));
    localStorage.setItem(PAYMENT_KEY, WAITING);
    window.dispatchEvent(new StorageEvent('storage', { key: PAYMENT_KEY, newValue: WAITING }));
    await waitFor(() => expect(within(preview).queryByRole('button', CONFIRM)).toBeNull());
    expect(screen.getByRole('button', { name: 'Check payment status' })).toBeInTheDocument();
  });

  it('reads the stored payment again before it sends and opens no second payment', async () => {
    const fetch = pressFetch({ checkout: 'Pending' });
    const preview = await openPreview(fetch);
    fireEvent.click(within(preview).getByRole('checkbox'));
    // The other tab wrote its payment, but the storage event has not arrived yet.
    localStorage.setItem(PAYMENT_KEY, WAITING);
    fireEvent.click(within(preview).getByRole('button', CONFIRM));
    expect(await screen.findByRole('button', { name: 'Check payment status' })).toBeInTheDocument();
    expect(calls(fetch, SUBSCRIPTION_PATHS.startCheckout)).toHaveLength(0);
  });
});

describe('CW-P35 failed start', () => {
  it.each([403, 422, 429, 503])('keeps the button and shows the %s message', async (code) => {
    const fetch = pressFetch({ startErrors: [code] });
    const preview = await openPreview(fetch);
    fireEvent.click(within(preview).getByRole('checkbox'));
    fireEvent.click(within(preview).getByRole('button', CONFIRM));
    expect(await within(preview).findByRole('alert')).toBeInTheDocument();
    expect(within(preview).getByRole('button', CONFIRM)).toBeEnabled();
  });

  it('keeps the button during retries and every plan locked until the last attempt ends', async () => {
    const fetch = pressFetch({ startErrors: [0, 0, 0] });
    const preview = await openPreview(fetch);
    fireEvent.click(within(preview).getByRole('checkbox'));
    fireEvent.click(within(preview).getByRole('button', CONFIRM));
    await waitFor(() => expect(calls(fetch, SUBSCRIPTION_PATHS.startCheckout)).toHaveLength(1));
    // Between the attempts the button stays and says that it is working.
    expect(within(preview).getByRole('button', { name: 'Processing' })).toBeInTheDocument();
    fireEvent.click(within(preview).getByRole('button', { name: 'Cancel' }));
    const other = await choose('Business');
    fireEvent.click(within(other).getByRole('checkbox'));
    expect(within(other).getByRole('button', CONFIRM)).toBeDisabled();
    await waitFor(() => expect(calls(fetch, SUBSCRIPTION_PATHS.startCheckout)).toHaveLength(3), {
      timeout: 5000,
    });
    await waitFor(() => expect(within(other).getByRole('button', CONFIRM)).toBeEnabled());
  }, 10000);
});

describe('CW-P35 unknown payment', () => {
  it('drops the stored payment when Press does not know it', async () => {
    const fetch = pressFetch({ statusError: 404 });
    const preview = await openPreview(fetch);
    fireEvent.click(within(preview).getByRole('checkbox'));
    fireEvent.click(within(preview).getByRole('button', CONFIRM));
    await waitFor(() => expect(localStorage.getItem(PAYMENT_KEY)).toBeNull());
    // The notice stays in the live region and says why the payment went.
    const notice = await screen.findByText('Payment not found. You can start a new payment.');
    expect(notice.closest('[aria-live="polite"]')).not.toBeNull();
    fireEvent.click(within(preview).getByRole('button', { name: 'Cancel' }));
    const other = await choose('Business');
    fireEvent.click(within(other).getByRole('checkbox'));
    expect(within(other).getByRole('button', CONFIRM)).toBeEnabled();
  });
});

describe('CW-P35 preview rows', () => {
  const fact = (preview: HTMLElement, label: string) =>
    within(preview).getByText(label, { selector: 'dt' }).nextElementSibling?.textContent ?? '';

  it('shows the amount due now', async () => {
    const preview = await openPreview(pressFetch());
    expect(fact(preview, 'Due now')).toMatch(/^.*1,499\.00$/);
  });

  it('writes Not known for a current plan that is not in the list', async () => {
    const preview = await openPreview(pressFetch({ plan: 'press-tr-legacy' }));
    expect(fact(preview, 'Current plan')).toBe('Not known');
  });

  it('uses price_try only on a Turkish lira row', () => {
    expect(
      parsePanelPlans([{ name: 'press-us-starter', currency: 'USD', price: null, price_try: 499 }]),
    ).toEqual([]);
  });
});

describe('CW-P35 stop renewal focus', () => {
  it('moves the focus into the question, back to the button and to the title', async () => {
    renderPage(env(pressFetch()));
    fireEvent.click(await screen.findByRole('button', { name: 'Stop renewal' }));
    const group = screen.getByRole('group', { name: 'Stop the renewal?' });
    expect(group).toHaveFocus();
    fireEvent.click(within(group).getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: 'Stop renewal' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Stop renewal' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm stop' }));
    const current = screen.getByRole('region', { name: 'Current subscription' });
    const title = within(current).getByRole('heading', { name: 'Current subscription' });
    await waitFor(() => expect(title).toHaveFocus());
  });
});

const NOTICE = '[aria-live="polite"]';

describe('CW-P35 stale subscription', () => {
  it('reads the subscription when another tab ends its payment before it opens the lock', async () => {
    const fetch = pressFetch({ checkout: 'Pending' });
    const preview = await openPreview(fetch);
    fireEvent.click(within(preview).getByRole('checkbox'));
    localStorage.setItem(PAYMENT_KEY, WAITING);
    window.dispatchEvent(new StorageEvent('storage', { key: PAYMENT_KEY, newValue: WAITING }));
    await waitFor(() => expect(within(preview).queryByRole('button', CONFIRM)).toBeNull());
    // The other tab paid for Business and dropped its record.
    fetch.setPlan('press-tr-business');
    localStorage.removeItem(PAYMENT_KEY);
    window.dispatchEvent(new StorageEvent('storage', { key: PAYMENT_KEY, newValue: null }));
    expect(within(preview).queryByRole('button', CONFIRM)).toBeNull();
    const current = screen.getByRole('region', { name: 'Current subscription' });
    expect(await within(current).findByText(/^Business · /)).toBeInTheDocument();
    expect(within(preview).getByText('This is your current plan.')).toBeInTheDocument();
    expect(within(preview).queryByRole('button', CONFIRM)).toBeNull();
    expect(calls(fetch, SUBSCRIPTION_PATHS.startCheckout)).toHaveLength(0);
  });

  it('reads the subscription before it starts and opens no payment for the current plan', async () => {
    const fetch = pressFetch();
    const preview = await openPreview(fetch);
    fireEvent.click(within(preview).getByRole('checkbox'));
    // No storage event came, for example because the other tab could not store its record.
    fetch.setPlan('press-tr-business');
    fireEvent.click(within(preview).getByRole('button', CONFIRM));
    const notice = await screen.findByText('Your plan is already Business. No payment started.');
    expect(notice.closest(NOTICE)).not.toBeNull();
    expect(calls(fetch, SUBSCRIPTION_PATHS.startCheckout)).toHaveLength(0);
    const current = screen.getByRole('region', { name: 'Current subscription' });
    expect(within(current).getByText(/^Business · /)).toBeInTheDocument();
  });

  it('starts no payment when the subscription cannot be read', async () => {
    const fetch = pressFetch({ infoReads: 1 });
    const preview = await openPreview(fetch);
    fireEvent.click(within(preview).getByRole('checkbox'));
    fireEvent.click(within(preview).getByRole('button', CONFIRM));
    // The result is not known. The key stays, so the next press sends the same key.
    const text =
      'We did not get an answer. Select the button again. The action will not run twice.';
    expect((await within(preview).findByText(text)).closest(NOTICE)).not.toBeNull();
    expect(calls(fetch, SUBSCRIPTION_PATHS.startCheckout)).toHaveLength(0);
    await waitFor(() => expect(within(preview).getByRole('button', CONFIRM)).toBeEnabled());
  });
});

describe('CW-P35 payment notice focus and repeat', () => {
  const focusedNotice = () => document.activeElement?.closest(NOTICE) ?? null;

  it('moves the focus to the notice when the confirm button leaves', async () => {
    const fetch = pressFetch({ checkout: 'Pending' });
    const preview = await openPreview(fetch);
    fireEvent.click(within(preview).getByRole('checkbox'));
    const confirm = within(preview).getByRole('button', CONFIRM);
    confirm.focus();
    fireEvent.click(confirm);
    await waitFor(() => expect(within(preview).queryByRole('button', CONFIRM)).toBeNull());
    await waitFor(() => expect(focusedNotice()).not.toBeNull());
    expect(document.activeElement).toHaveTextContent('Pay on the payment page.');
  });

  it('moves the focus to the notice when the check button leaves', async () => {
    const fetch = pressFetch({ checkout: 'Pending' });
    await startPending(fetch);
    const check = await screen.findByRole('button', { name: 'Check payment status' });
    check.focus();
    fetch.setCheckout('Failed');
    fireEvent.click(check);
    await screen.findByText('The payment failed. Your plan has not changed. You can try again.');
    await waitFor(() => expect(focusedNotice()).not.toBeNull());
  });

  it('shows the warning again after every failed check', async () => {
    const fetch = pressFetch({ checkout: 'Pending', statusError: 503 });
    await startPending(fetch);
    const text = 'The payment status could not be read.';
    const check = await screen.findByRole('button', { name: 'Check payment status' });
    fireEvent.click(check);
    await waitFor(() => expect(calls(fetch, SUBSCRIPTION_PATHS.checkoutStatus)).toHaveLength(2));
    await waitFor(() => expect(screen.getByText(text)).toBeInTheDocument());
    const first = screen.getByText(text);
    await waitFor(() => expect(check).toBeEnabled());
    fireEvent.click(check);
    await waitFor(() => expect(calls(fetch, SUBSCRIPTION_PATHS.checkoutStatus)).toHaveLength(3));
    await waitFor(() => expect(screen.getByText(text)).not.toBe(first));
  });
});

describe('CW-P35 unread subscription keeps the key', () => {
  const sentKey = (call: unknown[]) =>
    (call[1] as RequestInit).headers as Record<string, string> | undefined;
  const uncertain =
    'We did not get an answer. Select the button again. The action will not run twice.';

  it('sends the same key after a lost start and a failed subscription read', async () => {
    // Read 1 opens the page. Reads 2 to 4 go before the three lost attempts. Read 5 fails.
    const fetch = pressFetch({ startErrors: [0, 0, 0], failReads: [5] });
    const preview = await openPreview(fetch);
    fireEvent.click(within(preview).getByRole('checkbox'));
    const confirm = within(preview).getByRole('button', CONFIRM);
    fireEvent.click(confirm);
    await waitFor(() => expect(calls(fetch, SUBSCRIPTION_PATHS.startCheckout)).toHaveLength(3), {
      timeout: 5000,
    });
    await waitFor(() => expect(confirm).toHaveTextContent(CONFIRM.name));
    fireEvent.click(confirm);
    await waitFor(() => expect(calls(fetch, SUBSCRIPTION_PATHS.info)).toHaveLength(5));
    // The result is not known, so the text never says that no payment started.
    expect(await within(preview).findByText(uncertain)).toBeInTheDocument();
    expect(screen.queryByText(/No payment started/)).toBeNull();
    await waitFor(() => expect(confirm).toHaveTextContent(CONFIRM.name));
    fireEvent.click(confirm);
    await waitFor(() => expect(calls(fetch, SUBSCRIPTION_PATHS.startCheckout)).toHaveLength(4));
    const keys = calls(fetch, SUBSCRIPTION_PATHS.startCheckout).map(
      (call) => sentKey(call)?.['Idempotency-Key'],
    );
    expect(keys[0]).toBeTruthy();
    expect(new Set(keys).size).toBe(1);
  }, 10000);

  it('shows the warning again after two failed reads in a row', async () => {
    const fetch = pressFetch({ failReads: [2, 3] });
    const preview = await openPreview(fetch);
    fireEvent.click(within(preview).getByRole('checkbox'));
    const confirm = within(preview).getByRole('button', CONFIRM);
    fireEvent.click(confirm);
    const first = await within(preview).findByText(uncertain);
    await waitFor(() => expect(confirm).toHaveTextContent(CONFIRM.name));
    fireEvent.click(confirm);
    await waitFor(() => expect(calls(fetch, SUBSCRIPTION_PATHS.info)).toHaveLength(3));
    await waitFor(() => expect(within(preview).getByText(uncertain)).not.toBe(first));
    expect(within(preview).getAllByText(uncertain)).toHaveLength(1);
    expect(calls(fetch, SUBSCRIPTION_PATHS.startCheckout)).toHaveLength(0);
  });
});

describe('CW-P35 second tab race', () => {
  it('keeps a new payment of another tab when an older read ends later', async () => {
    const fetch = pressFetch({ checkout: 'Pending' });
    await openPreview(fetch);
    const before = calls(fetch, SUBSCRIPTION_PATHS.info).length;
    // The other tab ended its payment, then started a new one before this read returned.
    window.dispatchEvent(new StorageEvent('storage', { key: PAYMENT_KEY, newValue: null }));
    localStorage.setItem(PAYMENT_KEY, WAITING);
    window.dispatchEvent(new StorageEvent('storage', { key: PAYMENT_KEY, newValue: WAITING }));
    await waitFor(() => expect(calls(fetch, SUBSCRIPTION_PATHS.info)).toHaveLength(before + 1));
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(screen.getByRole('button', { name: 'Check payment status' })).toBeInTheDocument();
  });
});

/** Holds the answer of the next call to `path` until `release`. Press already did the work. */
function holdNext(fetch: PressFetch, path: string) {
  const answer = fetch.getMockImplementation()!;
  let armed = true;
  let release!: (value?: undefined) => void;
  const gate = new Promise<undefined>((resolve) => (release = resolve));
  fetch.mockImplementation(async (input, init) => {
    const response = await answer(input, init);
    if (!armed || new URL(String(input)).pathname !== path) return response;
    armed = false;
    await gate;
    return response;
  });
  return () => act(async () => release(undefined));
}

describe('CW-P35 late status answers', () => {
  const CHECK = { name: 'Check payment status' } as const;

  it('keeps the success when an older Pending answer arrives later', async () => {
    const fetch = pressFetch({ checkout: 'Pending' });
    await startPending(fetch);
    const release = holdNext(fetch, SUBSCRIPTION_PATHS.checkoutStatus);
    fireEvent.click(await screen.findByRole('button', CHECK));
    await waitFor(() => expect(calls(fetch, SUBSCRIPTION_PATHS.checkoutStatus)).toHaveLength(2));
    fetch.setCheckout('SUCCESS');
    fireEvent.click(screen.getByRole('button', CHECK));
    const success = await screen.findByText(/Your plan is now Business/);
    await release();
    expect(success).toBeInTheDocument();
    expect(screen.queryByRole('button', CHECK)).toBeNull();
  });

  it('keeps the payment of another tab when the answer for the old payment arrives later', async () => {
    const fetch = pressFetch({ checkout: 'Pending' });
    await startPending(fetch);
    const release = holdNext(fetch, SUBSCRIPTION_PATHS.checkoutStatus);
    fetch.setCheckout('Failed');
    fireEvent.click(await screen.findByRole('button', CHECK));
    await waitFor(() => expect(calls(fetch, SUBSCRIPTION_PATHS.checkoutStatus)).toHaveLength(2));
    // The other tab read Failed for the old payment and started a new one.
    localStorage.setItem(PAYMENT_KEY, WAITING);
    window.dispatchEvent(new StorageEvent('storage', { key: PAYMENT_KEY, newValue: WAITING }));
    await release();
    expect(localStorage.getItem(PAYMENT_KEY)).toContain('PTR-PAY-OTHER');
    expect(screen.queryByText(/The payment failed/)).toBeNull();
    expect(screen.getByRole('button', CHECK)).toBeInTheDocument();
  });
});

describe('CW-P35 old notices', () => {
  const checked = 'Status checked. The payment still waits.';

  it('drops the notice when another tab ends the payment', async () => {
    const fetch = pressFetch({ checkout: 'Pending' });
    await startPending(fetch);
    fireEvent.click(await screen.findByRole('button', { name: 'Check payment status' }));
    await screen.findByText(checked);
    localStorage.removeItem(PAYMENT_KEY);
    window.dispatchEvent(new StorageEvent('storage', { key: PAYMENT_KEY, newValue: null }));
    await waitFor(() => expect(screen.queryByText(checked)).toBeNull());
  });

  it('drops the notice before a new payment starts', async () => {
    const fetch = pressFetch({ statusError: 404 });
    const preview = await openPreview(fetch);
    fireEvent.click(within(preview).getByRole('checkbox'));
    fireEvent.click(within(preview).getByRole('button', CONFIRM));
    const gone = 'Payment not found. You can start a new payment.';
    await screen.findByText(gone);
    const release = holdNext(fetch, SUBSCRIPTION_PATHS.startCheckout);
    fireEvent.click(within(preview).getByRole('button', CONFIRM));
    await waitFor(() => expect(calls(fetch, SUBSCRIPTION_PATHS.startCheckout)).toHaveLength(2));
    expect(screen.queryByText(gone)).toBeNull();
    await release();
  });
});

describe('CW-P35 session errors on the subscription read', () => {
  it.each([
    [{ status: 401 }, 'Your session has ended. Sign in again.'],
    [
      { status: 400, body: { exc_type: 'CSRFTokenError' } },
      'The security check failed. Sign in again.',
    ],
  ])('shows the session text for %j and keeps the payment key', async (readError, text) => {
    const fetch = pressFetch({ failReads: [2], readError });
    const preview = await openPreview(fetch);
    fireEvent.click(within(preview).getByRole('checkbox'));
    fireEvent.click(within(preview).getByRole('button', CONFIRM));
    expect(await within(preview).findByText(text)).toBeInTheDocument();
    expect(within(preview).queryByText(/We did not get an answer/)).toBeNull();
    const name = idempotencyKeyName('example-site', 'plan-checkout', 'press-tr-business');
    expect(localStorage.getItem(name)).not.toBeNull();
    expect(calls(fetch, SUBSCRIPTION_PATHS.startCheckout)).toHaveLength(0);
  });
});
