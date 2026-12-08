import { cleanup, render, screen, waitFor } from '@testing-library/react';
import type { ComponentType } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AssistPanelContext } from '@/shell/assist/context';

import { useFeatureReadOnly } from '../feature-flag';
import { withFeatureGate } from '../feature-page';
import { moduleRegistrations } from '../registry';
import { ModuleProvider, type ModuleClient } from '../runtime';

const LEAVE = { app: 'hrms_tr', feature: 'leave' } as const;

/** The server's answer (`platform_core.subscription.feature_decision`), in the method envelope. */
function decision(
  operations: { read: boolean; write: boolean },
  reason: 'trial_ended' | 'plan' | 'suspended' | null = null,
) {
  return {
    message: {
      allowed: operations.read,
      operations: { ...operations, export: true },
      read_only_reason: reason,
      plan: 'ornek-plan',
      state: {
        installed: true,
        subscribed: reason !== 'suspended',
        enabled: true,
        suspended: reason === 'suspended',
        read_only: reason === 'trial_ended' || reason === 'plan',
      },
    },
  };
}

function Probe() {
  return <p>{useFeatureReadOnly() ? 'yalnız okuma' : 'yazma açık'}</p>;
}

function mount(Page: ComponentType, api: ModuleClient) {
  render(
    <AssistPanelContext.Provider value={{ open: false, toggle: vi.fn(), close: vi.fn() }}>
      <ModuleProvider
        value={{ tenant: 'example-site', user: 'example-user', mode: 'example', client: api }}
      >
        <MemoryRouter>
          <Page />
        </MemoryRouter>
      </ModuleProvider>
    </AssistPanelContext.Provider>,
  );
}

function gateClient(
  answer: unknown,
): ModuleClient & { getFeatureDecision: ReturnType<typeof vi.fn> } {
  const getFeatureDecision =
    answer instanceof Error ? vi.fn().mockRejectedValue(answer) : vi.fn().mockResolvedValue(answer);
  return { getFeatureDecision };
}

afterEach(cleanup);

describe('module feature flag (G-106)', () => {
  it('asks the server gate for the flag of the module', async () => {
    const api = gateClient(decision({ read: true, write: true }));
    mount(withFeatureGate(LEAVE, Probe), api);
    expect(await screen.findByText('yazma açık')).toBeVisible();
    expect(api.getFeatureDecision).toHaveBeenCalledWith(
      LEAVE,
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(screen.queryByRole('link', { name: 'Planı yükselt' })).not.toBeInTheDocument();
  });

  it.each([
    ['trial_ended', 'Deneme süreniz bitti.'],
    ['plan', 'Planınız yalnız okumaya izin verir.'],
    ['suspended', 'Aboneliğiniz askıya alındı.'],
  ] as const)('makes the module read-only and shows the upgrade call: %s', async (reason, text) => {
    mount(
      withFeatureGate(LEAVE, Probe),
      gateClient(decision({ read: true, write: false }, reason)),
    );
    expect(await screen.findByText('yalnız okuma')).toBeVisible();
    expect(screen.getByText(text, { exact: false })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Planı yükselt' })).toHaveAttribute(
      'href',
      '/site-plan',
    );
  });

  it('hides a module that the plan does not include and shows the upgrade call', async () => {
    mount(withFeatureGate(LEAVE, Probe), gateClient(decision({ read: false, write: false })));
    expect(await screen.findByText('Bu sayfa planınızda yok.', { exact: false })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Planı yükselt' })).toBeVisible();
    expect(screen.queryByText('yazma açık')).not.toBeInTheDocument();
    expect(screen.queryByText('yalnız okuma')).not.toBeInTheDocument();
  });

  it('does not open a write page in a read-only module', async () => {
    const api = gateClient(decision({ read: true, write: false }, 'trial_ended'));
    mount(withFeatureGate({ ...LEAVE, operation: 'write' }, Probe), api);
    expect(await screen.findByRole('link', { name: 'Planı yükselt' })).toBeVisible();
    expect(screen.queryByText('yalnız okuma')).not.toBeInTheDocument();
  });

  it('leaves the decision to the server when the gate gives no answer', async () => {
    // A site without a subscription setting answers 403. The server still checks every request.
    const api = gateClient(Object.assign(new Error('forbidden'), { kind: 'forbidden' }));
    mount(withFeatureGate(LEAVE, Probe), api);
    expect(await screen.findByText('yazma açık')).toBeVisible();
  });

  it('leaves the decision to the server when the answer breaks the contract', async () => {
    mount(withFeatureGate(LEAVE, Probe), gateClient({ message: { allowed: true } }));
    expect(await screen.findByText('yazma açık')).toBeVisible();
  });

  it('declares the flag on the leave pages of the module package', async () => {
    const flags = Object.fromEntries(moduleRegistrations.map((m) => [m.id, m.feature]));
    expect(flags['hr']).toEqual(LEAVE);
    expect(flags['hr-new']).toEqual({ ...LEAVE, operation: 'write' });
    expect(flags['account']).toBeUndefined();

    const hr = moduleRegistrations.find((m) => m.id === 'hr');
    const api: ModuleClient = {
      ...gateClient(decision({ read: false, write: false })),
      listLeaveApplications: vi.fn().mockResolvedValue([]),
    };
    mount((await hr!.load()).default, api);
    expect(await screen.findByRole('link', { name: 'Planı yükselt' })).toBeVisible();
    expect(api.listLeaveApplications).not.toHaveBeenCalled();
    // The first import of the leave page transforms its whole tree. That takes longer than 5 s.
  }, 30_000);

  it('removes the write actions of the leave list in a read-only module', async () => {
    const hr = moduleRegistrations.find((m) => m.id === 'hr');
    const api: ModuleClient = {
      ...gateClient(decision({ read: true, write: false }, 'suspended')),
      listLeaveApplications: vi.fn().mockResolvedValue([]),
    };
    mount((await hr!.load()).default, api);
    await waitFor(() => expect(api.listLeaveApplications).toHaveBeenCalled());
    expect(screen.getByRole('link', { name: 'Planı yükselt' })).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Yeni talep' })).not.toBeInTheDocument();
  });
});
