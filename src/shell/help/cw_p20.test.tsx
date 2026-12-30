/**
 * CW-P20-B: the user reports a wrong translation from the help panel.
 * The request carries the key, the language, the page path and the catalogue version.
 * The product call site is the shell's help tab and help panel.
 */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { act, useEffect } from 'react';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LanguageProvider, translate, useSetLanguage } from '@/app/locale';
import { catalogVersion } from '@/app/locale/messages';

import { AppShell } from '../layout/AppShell';
import type { ShellHelpData, ShellViewData } from '../view-data';
import { ViewDataProvider } from '../view-data';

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

/** Lets a test move to another page or language while the form is open. */
const drive: { navigate?: (path: string) => void; setLanguage?: (code: string) => void } = {};
function Driver() {
  const navigate = useNavigate();
  const setLanguage = useSetLanguage();
  useEffect(() => {
    drive.navigate = navigate;
    drive.setLanguage = (code) => setLanguage(code);
  }, [navigate, setLanguage]);
  return null;
}

function renderShell(help: ShellHelpData) {
  mockMedia();
  const viewData: ShellViewData = { help };
  render(
    <MemoryRouter initialEntries={['/ornek/kayit?ara=gizli']}>
      <LanguageProvider initialLanguage="tr">
        <ViewDataProvider value={viewData}>
          <Driver />
          <AppShell>
            <p>Sayfa içeriği</p>
          </AppShell>
        </ViewDataProvider>
      </LanguageProvider>
    </MemoryRouter>,
  );
}

function fakeHelp(over: Partial<ShellHelpData> = {}): ShellHelpData {
  return {
    loadComponent: vi.fn(async () => null),
    loadField: vi.fn(async () => null),
    reportTranslation: vi.fn(async () => undefined),
    ...over,
  };
}

async function openPanel() {
  await userEvent.click(screen.getByRole('button', { name: /^Yardım$/ }));
  await waitFor(() => expect(document.getElementById('shell-help')).not.toHaveAttribute('hidden'));
  return within(document.getElementById('shell-help') as HTMLElement);
}

/** The switch in the help panel shows a catalogue text. That text is the one reported. */
const SWITCH_TEXT = translate('tr', 'controls.switch.status.off');
/** An option row of the open antd list. */
const OPTION = '.ant-select-item-option-content';

// The antd list is slow in jsdom when the whole suite runs in parallel. The default 5 s was tight.
describe('CW-P20-B: çeviri hatasını bildir', { timeout: 15_000 }, () => {
  it('bildirim anahtarı, dili, sayfa yolunu ve katalog sürümünü taşır', async () => {
    const help = fakeHelp();
    renderShell(help);
    const panel = await openPanel();

    await userEvent.click(panel.getByRole('button', { name: 'Çeviri hatasını bildir' }));
    const form = within(panel.getByRole('form', { name: 'Çeviri hatasını bildir' }));
    await userEvent.click(form.getByRole('combobox', { name: 'Hatalı metin' }));
    await userEvent.click(await screen.findByText(SWITCH_TEXT, { selector: OPTION }));
    await userEvent.type(form.getByRole('textbox', { name: 'Kısa not' }), 'Yanlış kelime');
    await userEvent.click(form.getByRole('button', { name: 'Gönder' }));

    await waitFor(() => expect(help.reportTranslation).toHaveBeenCalledTimes(1));
    expect(help.reportTranslation).toHaveBeenCalledWith(
      {
        key: 'controls.switch.status.off',
        locale: 'tr-TR',
        path: '/ornek/kayit',
        catalog_version: catalogVersion('tr-TR'),
        note: 'Yanlış kelime',
      },
      expect.any(AbortSignal),
    );
    expect(await panel.findByRole('status')).toHaveTextContent('Bildiriminiz gönderildi.');
  });

  it('metin seçilmeden gönderilmez ve neden söylenir', async () => {
    const help = fakeHelp();
    renderShell(help);
    const panel = await openPanel();
    await userEvent.click(panel.getByRole('button', { name: 'Çeviri hatasını bildir' }));
    await userEvent.click(panel.getByRole('button', { name: 'Gönder' }));
    // The error is announced and focus moves to the list.
    expect(await panel.findByRole('alert')).toHaveTextContent('Önce hatalı metni seçin.');
    expect(panel.getByRole('combobox', { name: 'Hatalı metin' })).toHaveFocus();
    expect(help.reportTranslation).not.toHaveBeenCalled();
  });

  it('sayfada seçilen metin listede yoksa kullanıcıya söylenir', async () => {
    renderShell(fakeHelp());
    const panel = await openPanel();
    const spy = vi
      .spyOn(window, 'getSelection')
      .mockReturnValue({ toString: () => 'Listede olmayan metin' } as Selection);
    await userEvent.click(panel.getByRole('button', { name: 'Çeviri hatasını bildir' }));
    spy.mockRestore();
    expect(
      panel.getByText('Seçtiğiniz metin bu listede yok. Bu metin henüz bildirilemiyor.'),
    ).toBeInTheDocument();
  });

  it('sayfada seçilen metin listede varsa seçili gelir', async () => {
    renderShell(fakeHelp());
    const panel = await openPanel();
    const spy = vi
      .spyOn(window, 'getSelection')
      .mockReturnValue({ toString: () => SWITCH_TEXT } as Selection);
    await userEvent.click(panel.getByRole('button', { name: 'Çeviri hatasını bildir' }));
    spy.mockRestore();
    const form = within(panel.getByRole('form', { name: 'Çeviri hatasını bildir' }));
    expect(
      form.getByText(SWITCH_TEXT, { selector: '.ant-select-selection-item' }),
    ).toBeInTheDocument();
  });

  it('form kapanınca odak bildirim düğmesine döner', async () => {
    renderShell(fakeHelp());
    const panel = await openPanel();
    const toggle = panel.getByRole('button', { name: 'Çeviri hatasını bildir' });
    await userEvent.click(toggle);
    await userEvent.click(panel.getByRole('button', { name: 'Vazgeç' }));
    expect(panel.queryByRole('form', { name: 'Çeviri hatasını bildir' })).toBeNull();
    expect(toggle).toHaveFocus();
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  it('sunucu reddederse hata söylenir ve form açık kalır', async () => {
    const help = fakeHelp({ reportTranslation: vi.fn(async () => Promise.reject(new Error('x'))) });
    renderShell(help);
    const panel = await openPanel();
    await userEvent.click(panel.getByRole('button', { name: 'Çeviri hatasını bildir' }));
    await userEvent.click(panel.getByRole('combobox', { name: 'Hatalı metin' }));
    await userEvent.click(await screen.findByText(SWITCH_TEXT, { selector: OPTION }));
    await userEvent.click(panel.getByRole('button', { name: 'Gönder' }));
    expect(await panel.findByRole('alert')).toHaveTextContent('Bildirim gönderilemedi.');
    expect(panel.getByRole('form', { name: 'Çeviri hatasını bildir' })).toBeInTheDocument();
  });

  it('sunucu bağlantısı yoksa düğme çizilmez', async () => {
    const { reportTranslation: _unused, ...rest } = fakeHelp();
    renderShell(rest);
    const panel = await openPanel();
    expect(panel.queryByRole('button', { name: 'Çeviri hatasını bildir' })).toBeNull();
  });

  it('form açıkken sayfa ya da dil değişirse bildirim formun açıldığı sayfayı taşır', async () => {
    const help = fakeHelp();
    renderShell(help);
    const panel = await openPanel();
    const openedVersion = catalogVersion('tr-TR');
    await userEvent.click(panel.getByRole('button', { name: 'Çeviri hatasını bildir' }));
    await userEvent.click(panel.getByRole('combobox', { name: 'Hatalı metin' }));
    await userEvent.click(await screen.findByText(SWITCH_TEXT, { selector: OPTION }));
    await userEvent.type(panel.getByRole('textbox', { name: 'Kısa not' }), 'Eski sayfa');

    act(() => drive.navigate?.('/baska/sayfa'));
    act(() => drive.setLanguage?.('en'));

    // The note the user wrote stays. The form keeps the page, language and version it opened with.
    const note = await screen.findByRole('textbox', { name: /Short note|Kısa not/ });
    expect(note).toHaveValue('Eski sayfa');
    await userEvent.click(screen.getByRole('button', { name: /^(Send|Gönder)$/ }));
    await waitFor(() => expect(help.reportTranslation).toHaveBeenCalledTimes(1));
    expect(help.reportTranslation).toHaveBeenCalledWith(
      {
        key: 'controls.switch.status.off',
        locale: 'tr-TR',
        path: '/ornek/kayit',
        catalog_version: openedVersion,
        note: 'Eski sayfa',
      },
      expect.any(AbortSignal),
    );
  });
});
