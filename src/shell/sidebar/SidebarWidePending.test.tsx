// AJA-3667, acceptance 3: before the wide chunk arrives, the submenu opens with click and keyboard.
// The wide chunk never resolves in this file. The sidebar is drawn solid, in the same DOM place.
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@ant-design/x', () => import('../testing/antdXMock'));
vi.mock('../wide', () => new Promise(() => undefined));

import { FocusDimProvider } from '../focus-dim';
import { routeNav } from '../nav';
import { sampleAgents, sampleNav, sampleWorkspaces } from '../sampleData';
import { Sidebar } from './Sidebar';
import { renderInTurkish as render } from '@/shell/testing/renderInTurkish';

function setup(variant: 'solid' | 'rail' = 'solid') {
  const user = userEvent.setup();
  render(
    <MemoryRouter initialEntries={['/']}>
      <FocusDimProvider>
        <Sidebar
          variant={variant}
          onVariantChange={vi.fn()}
          nav={[...routeNav, ...sampleNav]}
          agents={sampleAgents}
          workspaces={{ items: sampleWorkspaces, current: 'a' }}
        />
      </FocusDimProvider>
    </MemoryRouter>,
  );
  return { user };
}

describe('geniş parça gelmeden önce', () => {
  it('kenar çubuğu dolu çizilir, rail anahtarı ve kayan zemin yoktur', () => {
    setup('rail');
    expect(document.body.querySelector('.shell-sb')).toHaveAttribute('data-variant', 'solid');
    expect(screen.queryByRole('button', { name: /görünüme geç/ })).toBeNull();
    expect(document.body.querySelector('.shell-glide')).toBeNull();
  });

  it('alt menü tıklamayla menü içinde açılır ve ikinci tıklama kapatır', async () => {
    const { user } = setup();
    const parent = screen.getByRole('button', { name: 'Satış' });
    await user.click(parent);
    const fly = await screen.findByRole('group', { name: 'Satış' });
    expect(fly).toHaveAttribute('data-placed', 'true');
    expect(fly).not.toHaveAttribute('data-float');
    expect(parent.closest('li')).toContainElement(fly);
    await user.click(parent);
    expect(parent).toHaveAttribute('aria-expanded', 'false');
  });

  it('alt menü klavyeyle açılır, sağ ok ilk öğeye gider, Escape kapatır', async () => {
    const { user } = setup();
    const parent = screen.getByRole('button', { name: 'Satış' });
    act(() => parent.focus());
    await user.keyboard('{ArrowRight}');
    const fly = await screen.findByRole('group', { name: 'Satış' });
    expect(fly).toContainElement(document.activeElement as HTMLElement);
    await user.keyboard('{Escape}');
    expect(parent).toHaveAttribute('aria-expanded', 'false');
    expect(parent).toHaveFocus();
  });
});
