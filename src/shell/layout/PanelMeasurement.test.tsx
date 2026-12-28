// CW-P43: the panel sends the route template, one page view per route change.
import { act, render } from '@testing-library/react';
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { resetAnalyticsForTests, saveConsent } from '@/analytics';

import { PanelMeasurement } from './PanelMeasurement';
import { panelRouteTemplate } from './panelRouteTemplate';

describe('panelRouteTemplate', () => {
  it('parametreleri şablona çevirir, belge adını göndermez', () => {
    expect(panelRouteTemplate('/satis/fatura', { module: 'satis', doctype: 'fatura' })).toBe(
      '/:module/:doctype',
    );
    expect(
      panelRouteTemplate('/satis/fatura/FTR-0001', {
        module: 'satis',
        doctype: 'fatura',
        name: 'FTR-0001',
      }),
    ).toBe('/:module/:doctype/:name');
    expect(panelRouteTemplate('/account', {})).toBe('/account');
    expect(panelRouteTemplate('/', {})).toBe('/');
  });
});

type Win = Window & Record<string, unknown>;
const ga4PageViews = () =>
  (((window as unknown as Win)['atonotaGa4Katmani'] as IArguments[] | undefined) ?? [])
    .map((a) => Array.from(a))
    .filter((a) => a[0] === 'event' && a[1] === 'page_view')
    .map((a) => (a[2] as { page_path: string }).page_path);

describe('PanelMeasurement', () => {
  beforeEach(() => {
    localStorage.clear();
    resetAnalyticsForTests();
    saveConsent({ ga4: true });
    const meta = document.createElement('meta');
    meta.name = 'atonota-olcum-ayarlari';
    meta.content = JSON.stringify({ ga4: { id: 'sahte-ga4-1', scriptBase: '/__sahte-satici' } });
    document.head.append(meta);
  });
  afterEach(() => {
    resetAnalyticsForTests();
    Reflect.deleteProperty(window, 'atonotaGa4Katmani');
    document.head
      .querySelectorAll('meta[name="atonota-olcum-ayarlari"], script')
      .forEach((m) => m.remove());
  });

  it('rota değişiminde tek page_view, yeniden çizimde hiç göndermez', async () => {
    const Layout = () => (
      <>
        <PanelMeasurement />
        <Outlet />
      </>
    );
    const router = createMemoryRouter(
      [
        {
          element: <Layout />,
          children: [
            { path: '/', element: <p>ana</p> },
            { path: '/:module/:doctype', element: <p>liste</p> },
          ],
        },
      ],
      { initialEntries: ['/'] },
    );
    const view = render(<RouterProvider router={router} />);
    await act(async () => {
      await import('@/analytics/runtime');
    });
    await act(() => router.navigate('/satis/fatura'));
    view.rerender(<RouterProvider router={router} />);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(ga4PageViews()).toEqual(['/', '/:module/:doctype']);
  });
});
