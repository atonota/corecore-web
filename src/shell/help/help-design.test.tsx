import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { layout } from '@/design/tokens';

import { AppShell } from '../layout/AppShell';
import { render } from '../testing/turkish';
import { helpDockQuery, shellTokens } from '../tokens';
import type { ShellHelpAnswer, ShellHelpData, ShellViewData } from '../view-data';
import { ViewDataProvider } from '../view-data';
import { HelpDoctype, HelpMarker, SELF_HELP_KEY } from './index';

/**
 * AJA-6226: differences between the G-137 design and the code (AJA-6225, section 13).
 * The server connection is a fake. No live data is used.
 */
const original = window.matchMedia;

function mockMedia() {
  window.matchMedia = (query: string) =>
    ({
      matches: query.includes('max-') ? false : query.includes('min-width'),
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    }) as MediaQueryList;
}

afterEach(() => {
  window.matchMedia = original;
  localStorage.clear();
});

const answer = (over: Partial<ShellHelpAnswer> = {}): ShellHelpAnswer => ({
  title: 'Kayıt formu',
  content: 'Kaydı bu formda düzenlersiniz.',
  tour_url: null,
  doc_url: null,
  support_url: null,
  ...over,
});

function fakeHelp(over: Partial<ShellHelpData> = {}): ShellHelpData {
  return {
    loadComponent: vi.fn(async () => answer()),
    loadField: vi.fn(async () => null),
    ...over,
  };
}

function renderShell(help: ShellHelpData | undefined) {
  const viewData: ShellViewData = help ? { help } : {};
  render(
    <MemoryRouter>
      <ViewDataProvider value={viewData}>
        <AppShell>
          <HelpMarker
            target={{
              kind: 'component',
              componentId: 'record-form',
              labelKey: 'record.helpComponentLabel',
            }}
          />
          <HelpDoctype.Provider value="Örnek Kayıt">
            <HelpMarker target={{ kind: 'field', label: 'Başlık', fieldname: 'title' }} />
          </HelpDoctype.Provider>
        </AppShell>
      </ViewDataProvider>
    </MemoryRouter>,
  );
}

async function panelReady() {
  await waitFor(() =>
    expect(document.getElementById('shell-help')).toContainElement(
      document.activeElement as HTMLElement,
    ),
  );
  return document.getElementById('shell-help') as HTMLElement;
}

const fieldMark = () => screen.getByRole('button', { name: 'Başlık alanının yardımı' });
const compMark = () => screen.getByRole('button', { name: 'Kayıt formu bileşeninin yardımı' });
const helpTab = () => screen.getByRole('button', { name: /^Yardım$/ });

describe('F3: hata durumunda "Yeniden dene" düğmesi', () => {
  it('düğme isteği yeniden gönderir; yardım gelince hata kalkar', async () => {
    localStorage.setItem(SELF_HELP_KEY, 'on');
    mockMedia();
    const loadComponent = vi
      .fn<ShellHelpData['loadComponent']>()
      .mockRejectedValueOnce(new Error('ağ'))
      .mockResolvedValue(answer());
    renderShell(fakeHelp({ loadComponent }));
    await userEvent.click(compMark());
    const p = within(await panelReady());
    const alert = await p.findByRole('alert');
    expect(alert).toHaveTextContent('Yardım yüklenemedi. Bağlantınızı denetleyin.');
    // The message no longer asks the user to press the marker: the drawer can cover it.
    expect(alert).not.toHaveTextContent(/işaretine/);
    const retry = p.getByRole('button', { name: 'Yeniden dene' });
    await userEvent.click(retry);
    expect(await p.findByText('Kaydı bu formda düzenlersiniz.')).toBeInTheDocument();
    expect(loadComponent).toHaveBeenCalledTimes(2);
    expect(p.queryByRole('alert')).toBeNull();
  });

  it('istek sürerken düğme yerinde kalır ve odak düğmede kalır', async () => {
    localStorage.setItem(SELF_HELP_KEY, 'on');
    mockMedia();
    let resolve: (value: ShellHelpAnswer | null) => void = () => undefined;
    const loadComponent = vi
      .fn<ShellHelpData['loadComponent']>()
      .mockRejectedValueOnce(new Error('ağ'))
      .mockImplementationOnce(
        () =>
          new Promise((r) => {
            resolve = r;
          }),
      );
    renderShell(fakeHelp({ loadComponent }));
    await userEvent.click(compMark());
    const p = within(await panelReady());
    const retry = await p.findByRole('button', { name: 'Yeniden dene' });
    await userEvent.click(retry);
    expect(await p.findByRole('status')).toHaveTextContent('Yardım yükleniyor.');
    expect(p.getByRole('button', { name: 'Yeniden dene' })).toBe(retry);
    expect(retry).toHaveFocus();
    expect(retry).toHaveClass('ant-btn-loading');
    expect(retry).toBeEnabled();
    resolve(answer());
    expect(await p.findByText('Kaydı bu formda düzenlersiniz.')).toBeInTheDocument();
    // The button is gone. The focus is on the topic title, not on the page.
    const topic = p.getByRole('heading', { name: 'Kayıt formu' });
    await waitFor(() => expect(topic).toHaveFocus());
    expect(topic).toHaveAttribute('tabindex', '-1');
  });

  it('istek yine başarısız olursa odak düğmede kalır', async () => {
    localStorage.setItem(SELF_HELP_KEY, 'on');
    mockMedia();
    const loadComponent = vi.fn(() => Promise.reject(new Error('ağ')));
    renderShell(fakeHelp({ loadComponent }));
    await userEvent.click(compMark());
    const p = within(await panelReady());
    const retry = await p.findByRole('button', { name: 'Yeniden dene' });
    await userEvent.click(retry);
    await waitFor(() => expect(loadComponent).toHaveBeenCalledTimes(2));
    expect(await p.findByRole('alert')).toBeInTheDocument();
    expect(retry).toHaveFocus();
  });
});

describe('F4: yükleniyor yazısı duyurulur', () => {
  it('"Yardım yükleniyor." bir durum bölgesindedir', async () => {
    localStorage.setItem(SELF_HELP_KEY, 'on');
    mockMedia();
    renderShell(fakeHelp({ loadComponent: vi.fn(() => new Promise<null>(() => undefined)) }));
    await userEvent.click(compMark());
    const p = within(await panelReady());
    expect(p.getByRole('status')).toHaveTextContent('Yardım yükleniyor.');
  });
});

describe('F8: yardımı olmayan alanda "Destek talebi" satırı', () => {
  it('sunucu genel destek bağlantısı verirse satır görünür', async () => {
    localStorage.setItem(SELF_HELP_KEY, 'on');
    mockMedia();
    renderShell(fakeHelp({ supportUrl: '/destek/yeni' }));
    await userEvent.click(fieldMark());
    const p = within(await panelReady());
    expect(await p.findByText('Bu alan için yardım metni yok.')).toBeInTheDocument();
    const link = p.getByRole('link', { name: 'Destek talebi' });
    expect(link).toHaveAttribute('href', '/destek/yeni');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAccessibleDescription('Yeni sekmede açılır.');
  });

  it('sunucu bağlantı vermezse satır görünmez; genel metin yine görünür', async () => {
    localStorage.setItem(SELF_HELP_KEY, 'on');
    mockMedia();
    renderShell(fakeHelp());
    await userEvent.click(fieldMark());
    const p = within(await panelReady());
    expect(await p.findByText('Bu alan için yardım metni yok.')).toBeInTheDocument();
    expect(p.queryByRole('link', { name: 'Destek talebi' })).toBeNull();
  });

  it('güvensiz genel destek bağlantısı çizilmez', async () => {
    localStorage.setItem(SELF_HELP_KEY, 'on');
    mockMedia();
    renderShell(fakeHelp({ supportUrl: 'javascript:alert(1)' }));
    await userEvent.click(fieldMark());
    const p = within(await panelReady());
    expect(await p.findByText('Bu alan için yardım metni yok.')).toBeInTheDocument();
    expect(p.queryByRole('link', { name: 'Destek talebi' })).toBeNull();
  });

  it('yardım metni varsa genel destek satırı eklenmez', async () => {
    localStorage.setItem(SELF_HELP_KEY, 'on');
    mockMedia();
    renderShell(fakeHelp({ supportUrl: '/destek/yeni' }));
    await userEvent.click(compMark());
    const p = within(await panelReady());
    expect(await p.findByText('Kaydı bu formda düzenlersiniz.')).toBeInTheDocument();
    expect(p.queryByRole('link', { name: 'Destek talebi' })).toBeNull();
  });
});

describe('F11: sayfa yardımı metni moda uyar', () => {
  it('mod kapalıyken metin modu açmayı önerir', async () => {
    mockMedia();
    renderShell(fakeHelp());
    await userEvent.click(helpTab());
    const p = within(await panelReady());
    expect(
      p.getByText(
        'Bu sayfa için yazılı yardım henüz yok. Alanların yardımını görmek için destek modunu açın.',
      ),
    ).toBeInTheDocument();
  });

  it('mod açıkken metin modu açmayı önermez', async () => {
    localStorage.setItem(SELF_HELP_KEY, 'on');
    mockMedia();
    renderShell(fakeHelp());
    await userEvent.click(helpTab());
    const p = within(await panelReady());
    expect(p.getByText('Bu sayfa için yazılı yardım henüz yok.')).toBeInTheDocument();
    expect(p.queryByText(/destek modunu açın/)).toBeNull();
  });
});

describe('F7: panel genişliği ve içerik eşiği tasarım tokenından gelir', () => {
  it('kabuk tokenları tasarım tokenlarına eşittir', () => {
    expect(shellTokens.help.width).toBe(layout.helpPanelWidth);
    expect(shellTokens.help.contentMin).toBe(layout.contentMinWidth);
    expect(helpDockQuery(false)).toBe(
      `(min-width: ${layout.sidebarWidth + layout.helpPanelWidth + layout.contentMinWidth}px)`,
    );
  });
});
