// AJA-3667, acceptance 4: if the wide chunk fails to load, the shell keeps working.
// No warning is shown. The error log holds no personal data.
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@ant-design/x', () => import('../testing/antdXMock'));
vi.mock('../wide', () => {
  throw new Error('chunk load failed for ali@example.com');
});

import { FocusDimProvider } from '../focus-dim';
import { routeNav } from '../nav';
import { sampleAgents, sampleNav, sampleWorkspaces } from '../sampleData';
import { Sidebar } from './Sidebar';
import { renderInTurkish as render } from '@/shell/testing/renderInTurkish';

describe('geniş parça yüklenemezse', () => {
  it('kabuk çalışır, uyarı yoktur, kayıtta kişisel veri yoktur', async () => {
    const logged: unknown[] = [];
    const spy = (...args: unknown[]) => void logged.push(...args);
    vi.spyOn(console, 'error').mockImplementation(spy);
    vi.spyOn(console, 'warn').mockImplementation(spy);
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/']}>
        <FocusDimProvider>
          <Sidebar
            variant="solid"
            onVariantChange={vi.fn()}
            nav={[...routeNav, ...sampleNav]}
            agents={sampleAgents}
            workspaces={{ items: sampleWorkspaces, current: 'a' }}
          />
        </FocusDimProvider>
      </MemoryRouter>,
    );
    // Let the failed import settle.
    await new Promise((r) => setTimeout(r, 20));
    const parent = screen.getByRole('button', { name: 'Satış' });
    await user.click(parent);
    expect(await screen.findByRole('group', { name: 'Satış' })).toHaveAttribute(
      'data-placed',
      'true',
    );
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('button', { name: /görünüme geç/ })).toBeNull();
    expect(JSON.stringify(logged.map(String))).not.toContain('example.com');
  });
});
