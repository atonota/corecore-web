import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Button } from 'antd';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { createPlatformSession } from '@/auth';
import { DESIGN_STYLE_ID } from '@/design/css-variables';
import { designSource } from '@/design/source';
import { SAMPLE_CSRF_TOKEN, sampleBootstrap } from '@/mocks/fixtures';
import { resetMockState } from '@/mocks/handlers';
import { mockServer } from '@/mocks/node';
import { WorkspaceIdentity } from '@/shell/header/WorkspaceIdentity';
import { WorkspaceSwitcher } from '@/shell/sidebar/WorkspaceSwitcher';
import { useViewData } from '@/shell/view-data';

import { Root } from './Root';

vi.mock('./App', async () => {
  const { ViewDataProvider } = await import('@/shell/view-data');
  function Probe() {
    const viewData = useViewData();
    const logoUrl = (viewData as { logoUrl?: string | null } | null)?.logoUrl;
    return (
      <div>
        <WorkspaceIdentity
          tenant="kiraci.example.test"
          environment="example"
          mode="ask"
          {...(logoUrl ? { logoUrl } : {})}
        />
        <WorkspaceSwitcher
          rail={false}
          data={{ items: [{ id: 'kiraci', name: 'kiraci.example.test' }], current: 'kiraci' }}
          {...(logoUrl ? { logoUrl } : {})}
        />
        <Button type="primary">Primary action</Button>
        <a href="#details">Tenant link</a>
      </div>
    );
  }
  return {
    AppContent: ({ viewData }: { viewData: Parameters<typeof ViewDataProvider>[0]['value'] }) => (
      <ViewDataProvider value={viewData}>
        <Probe />
      </ViewDataProvider>
    ),
  };
});

const SITE = 'https://kiraci.example.test';

function createSession() {
  return createPlatformSession({
    env: { VITE_SITE_URL: SITE },
    origin: SITE,
    document,
    navigate: vi.fn(),
    currentPath: () => '/',
    csrfToken: SAMPLE_CSRF_TOKEN,
  });
}

beforeAll(() => mockServer.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  mockServer.resetHandlers();
  resetMockState();
  document.getElementById(DESIGN_STYLE_ID)?.remove();
});
afterAll(() => mockServer.close());

describe('G-67 tenant logo in shell identity and workspace switcher', () => {
  it('renders the default monogram marks when no tenant logo is provided', () => {
    const identityProps: Parameters<typeof WorkspaceIdentity>[0] & { logoUrl?: string | null } = {
      environment: 'example',
      mode: 'ask',
      logoUrl: null,
    };
    const { container } = render(
      <>
        <WorkspaceIdentity {...identityProps} />
        <WorkspaceSwitcher
          rail={false}
          data={{ items: [{ id: 'a', name: 'acme.corecore.dev' }], current: 'a' }}
        />
      </>,
    );
    expect(container.querySelectorAll('img.shell-logo-img')).toHaveLength(0);
    expect(container.querySelectorAll('.shell-logo')).toHaveLength(2);
    expect(screen.getByText('corecore', { exact: true })).toBeVisible();
  });

  it('renders the tenant logo image and falls back to the monogram on image error', () => {
    const identityProps: Parameters<typeof WorkspaceIdentity>[0] & { logoUrl?: string | null } = {
      environment: 'example',
      mode: 'ask',
      logoUrl: '/files/tenant-logo.svg',
    };
    const switcherProps: Parameters<typeof WorkspaceSwitcher>[0] & { logoUrl?: string | null } = {
      rail: false,
      data: { items: [{ id: 'a', name: 'acme.corecore.dev' }], current: 'a' },
      logoUrl: '/files/tenant-logo.svg',
    };
    const { container } = render(
      <>
        <WorkspaceIdentity {...identityProps} />
        <WorkspaceSwitcher {...switcherProps} />
      </>,
    );
    const images = container.querySelectorAll<HTMLImageElement>('img.shell-logo-img');
    expect(images).toHaveLength(2);
    for (const img of images) {
      expect(img.getAttribute('src')).toBe('/files/tenant-logo.svg');
      expect(img.getAttribute('alt')).toBe('');
    }
    expect(container.querySelectorAll('.shell-logo')).toHaveLength(0);

    fireEvent.error(images[0]!);
    expect(container.querySelectorAll('img.shell-logo-img')).toHaveLength(1);
    expect(container.querySelectorAll('.shell-logo')).toHaveLength(1);
  });
});

describe('G-67 bootstrap branding integration in Root', () => {
  it('applies bootstrap logo_url and primary_color to design CSS, antd theme and shell logo', async () => {
    mockServer.use(
      http.get('*/api/method/platform_core.api.shell.get_bootstrap', () =>
        HttpResponse.json({
          message: {
            ...sampleBootstrap,
            branding: {
              logo_url: '/files/tenant-brand.svg',
              primary_color: '#0a7d5a',
            },
          },
        }),
      ),
    );

    const { container } = render(
      <Root session={createSession()} initialThemeChoice="light" engines={false} />,
    );

    await waitFor(() => {
      const css = document.getElementById(DESIGN_STYLE_ID)?.textContent ?? '';
      expect(css).toContain('--color-primary: #0a7d5a;');
    });

    const logos = container.querySelectorAll<HTMLImageElement>('img.shell-logo-img');
    expect(logos).toHaveLength(2);
    expect(logos[0]?.getAttribute('src')).toBe('/files/tenant-brand.svg');

    const antdStyleText = [...document.head.querySelectorAll('style')]
      .map((s) => s.textContent ?? '')
      .join('\n');
    expect(antdStyleText.toLowerCase()).toContain('#0a7d5a');
  });

  it.each([
    ['null branding values', { logo_url: null, primary_color: null }],
    [
      'external logo URL and invalid colour',
      { logo_url: 'https://evil.example/logo.svg', primary_color: 'red' },
    ],
    [
      'percent-encoded parent traversal in logo URL',
      { logo_url: '/files/%2e%2e/private.svg', primary_color: '#12345' },
    ],
    [
      'parent traversal and private path',
      { logo_url: '/private/files/logo.svg', primary_color: 'javascript:alert(1)' },
    ],
  ])('keeps default product branding on %s', async (_label, branding) => {
    mockServer.use(
      http.get('*/api/method/platform_core.api.shell.get_bootstrap', () =>
        HttpResponse.json({
          message: {
            ...sampleBootstrap,
            branding,
          },
        }),
      ),
    );

    const { container } = render(
      <Root session={createSession()} initialThemeChoice="light" engines={false} />,
    );
    await screen.findByRole('button', { name: 'Primary action' });

    const css = document.getElementById(DESIGN_STYLE_ID)?.textContent ?? '';
    expect(css).toContain(`--color-primary: ${designSource.primary.color};`);
    expect(container.querySelectorAll('img.shell-logo-img')).toHaveLength(0);
    expect(container.querySelectorAll('.shell-logo').length).toBeGreaterThan(0);
  });
});
