/**
 * CW-P20-B: the user reports a wrong translation from the help panel.
 * The request is the help contract's `TranslationReportRequest` (CC-P312). Its `context` carries
 * the key, the catalogue version and the page path.
 * The product call site is the shell's help tab and help panel.
 */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { act, useEffect } from 'react';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LanguageProvider, translate, useSetLanguage } from '@/app/locale';
import { catalogVersion } from '@/app/locale/messages';
import type { TranslationReportRequest } from '@/api';

import { AppShell } from '../layout/AppShell';
import type { ShellHelpData, ShellViewData } from '../view-data';
import { ViewDataProvider } from '../view-data';

const original = window.matchMedia;

/** Wide screen with the docked panel, or (`phone`) a narrow screen where the panel is a drawer. */
function mockMedia(phone = false) {
  window.matchMedia = (query: string) =>
    ({
      matches: phone ? false : query.includes('max-') ? false : query.includes('min-width'),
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

function renderShell(help: ShellHelpData, extra: Partial<ShellViewData> = {}, phone = false) {
  mockMedia(phone);
  const viewData: ShellViewData = { help, ...extra };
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
    reportTranslation: vi.fn(async () => ({ created: true })),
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

/** Opens the form, picks the switch text and writes a suggestion. */
async function fillReport(panel: ReturnType<typeof within>, suggestion = 'Kapalı') {
  await userEvent.click(panel.getByRole('button', { name: 'Çeviri hatasını bildir' }));
  const form = within(panel.getByRole('form', { name: 'Çeviri hatasını bildir' }));
  await userEvent.click(form.getByRole('combobox', { name: 'Hatalı metin' }));
  await userEvent.click(await screen.findByText(SWITCH_TEXT, { selector: OPTION }));
  if (suggestion)
    await userEvent.type(form.getByRole('textbox', { name: 'Doğru çeviri' }), suggestion);
  return form;
}

/** The contract body for the switch text on `/ornek/kayit`. */
function expectedBody(suggestion: string, version = catalogVersion('tr-TR')) {
  return {
    source_text: SWITCH_TEXT,
    language: 'tr-TR',
    suggestion,
    context: `controls.switch.status.off|${version}|/ornek/kayit`,
  } satisfies TranslationReportRequest;
}

// The antd list is slow in jsdom when the whole suite runs in parallel. The default 5 s was tight.
describe('CW-P20-B: çeviri hatasını bildir', { timeout: 15_000 }, () => {
  it('bildirim sözleşmedeki gövdeyi taşır: metin, dil, öneri ve anahtar, sürüm ve yol bağlamı', async () => {
    const help = fakeHelp();
    renderShell(help);
    const panel = await openPanel();
    const form = await fillReport(panel, 'Yanlış kelime');
    await userEvent.click(form.getByRole('button', { name: 'Gönder' }));

    await waitFor(() => expect(help.reportTranslation).toHaveBeenCalledTimes(1));
    expect(help.reportTranslation).toHaveBeenCalledWith(
      expectedBody('Yanlış kelime'),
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

  it('doğru çeviri yazılmadan gönderilmez; odak alana gider', async () => {
    const help = fakeHelp();
    renderShell(help);
    const panel = await openPanel();
    const form = await fillReport(panel, '');
    await userEvent.click(form.getByRole('button', { name: 'Gönder' }));
    expect(await panel.findByRole('alert')).toHaveTextContent('Önce doğru çeviriyi yazın.');
    expect(form.getByRole('textbox', { name: 'Doğru çeviri' })).toHaveFocus();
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
    expect(panel.getByText('Seçtiğiniz metin listede yok.')).toBeInTheDocument();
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

  it('Vazgeç taslağı siler ve odak bildirim düğmesine döner', async () => {
    renderShell(fakeHelp());
    const panel = await openPanel();
    const toggle = panel.getByRole('button', { name: 'Çeviri hatasını bildir' });
    await fillReport(panel, 'Taslak');
    await userEvent.click(panel.getByRole('button', { name: 'Vazgeç' }));
    expect(panel.queryByRole('form', { name: 'Çeviri hatasını bildir' })).toBeNull();
    expect(toggle).toHaveFocus();
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(toggle);
    expect(panel.getByRole('textbox', { name: 'Doğru çeviri' })).toHaveValue('');
  });

  it('panel kapanıp açılınca taslak, seçilen metin ve açılış bağlamı kalır', async () => {
    const help = fakeHelp();
    renderShell(help);
    let panel = await openPanel();
    await fillReport(panel, 'Taslak');
    await userEvent.click(panel.getByRole('button', { name: 'Yardımı kapat' }));
    await waitFor(() => expect(document.getElementById('shell-help')).toHaveAttribute('hidden'));
    act(() => drive.navigate?.('/baska/sayfa'));

    panel = await openPanel();
    const form = within(panel.getByRole('form', { name: 'Çeviri hatasını bildir' }));
    expect(form.getByRole('textbox', { name: 'Doğru çeviri' })).toHaveValue('Taslak');
    await userEvent.click(form.getByRole('button', { name: 'Gönder' }));
    await waitFor(() => expect(help.reportTranslation).toHaveBeenCalledTimes(1));
    expect(help.reportTranslation).toHaveBeenCalledWith(
      expectedBody('Taslak'),
      expect.any(AbortSignal),
    );
  });

  it('telefonda görev bağlantısı paneli kapatır; taslak kalır', async () => {
    const help = fakeHelp();
    const loadSidebars = async () => [
      {
        id: 'satis',
        label: 'Satış',
        module: 'selling',
        links: [{ label: 'Teklif', doctype: 'Quotation' }],
      },
    ];
    renderShell(help, { navigation: { loadSidebars } }, true);
    let panel = await openPanel();
    await fillReport(panel, 'Taslak');
    await userEvent.click(await panel.findByRole('link', { name: 'Teklif' }));
    await waitFor(() => expect(document.getElementById('shell-help')).toHaveAttribute('hidden'));

    panel = await openPanel();
    expect(panel.getByRole('textbox', { name: 'Doğru çeviri' })).toHaveValue('Taslak');
    await userEvent.click(panel.getByRole('button', { name: 'Gönder' }));
    await waitFor(() =>
      expect(help.reportTranslation).toHaveBeenCalledWith(
        expectedBody('Taslak'),
        expect.any(AbortSignal),
      ),
    );
  });

  it('aynı metin daha önce bildirildiyse bu söylenir', async () => {
    const help = fakeHelp({ reportTranslation: vi.fn(async () => ({ created: false })) });
    renderShell(help);
    const panel = await openPanel();
    const form = await fillReport(panel);
    await userEvent.click(form.getByRole('button', { name: 'Gönder' }));
    expect(await panel.findByRole('status')).toHaveTextContent('Bu metni daha önce bildirdiniz.');
    expect(panel.queryByRole('form', { name: 'Çeviri hatasını bildir' })).toBeNull();
  });

  it.each([
    [429, 'Çok fazla bildirim. Bir dakika sonra deneyin.'],
    [417, 'Bildirim geçersiz. Metni kısaltın.'],
    [500, 'Bildirim gönderilemedi. Yeniden deneyin.'],
  ])('sunucu %i ile reddederse anlaşılır ileti çıkar ve taslak kalır', async (status, text) => {
    const help = fakeHelp({
      reportTranslation: vi.fn(async () =>
        Promise.reject(Object.assign(new Error('x'), { status })),
      ),
    });
    renderShell(help);
    const panel = await openPanel();
    const form = await fillReport(panel);
    await userEvent.click(form.getByRole('button', { name: 'Gönder' }));
    expect(await panel.findByRole('alert')).toHaveTextContent(text);
    expect(form.getByRole('textbox', { name: 'Doğru çeviri' })).toHaveValue('Kapalı');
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
    await fillReport(panel, 'Eski sayfa');

    act(() => drive.navigate?.('/baska/sayfa'));
    act(() => drive.setLanguage?.('en'));

    // The suggestion stays. The form keeps the page, language and version it opened with.
    const note = await screen.findByRole('textbox', { name: /Correct translation|Doğru çeviri/ });
    expect(note).toHaveValue('Eski sayfa');
    await userEvent.click(screen.getByRole('button', { name: /^(Send|Gönder)$/ }));
    await waitFor(() => expect(help.reportTranslation).toHaveBeenCalledTimes(1));
    expect(help.reportTranslation).toHaveBeenCalledWith(
      expectedBody('Eski sayfa', openedVersion),
      expect.any(AbortSignal),
    );
  });
});
