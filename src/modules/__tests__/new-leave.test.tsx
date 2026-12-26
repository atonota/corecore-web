import { LanguageProvider } from '@/app/locale';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AssistPanelContext } from '@/shell/assist/context';

import LeavePage from '../hr/Page';
import NewLeavePage from '../hr/NewLeavePage';
import { LEAVE_PATHS, moduleRegistrations } from '../registry';
import { ModuleProvider, type ModuleClient } from '../runtime';

const context = {
  message: {
    employee: 'ORNEK-CALISAN-01',
    employee_name: 'Örnek Kişi 1',
    leave_type: null,
    leave_balance: 14,
    sources: {
      employee: 'Employee',
      employee_name: 'Employee',
      leave_type: null,
      leave_balance: 'Leave Ledger Entry',
    },
  },
};

function client(over: Partial<ModuleClient> = {}): ModuleClient {
  return {
    getLeaveRequestContext: vi.fn().mockResolvedValue(context),
    listLeaveTypes: vi.fn().mockResolvedValue(['Örnek Yıllık İzin', 'Örnek Mazeret İzni']),
    createLeaveApplication: vi.fn().mockResolvedValue({ name: 'ORNEK-IZIN-0100' }),
    ...over,
  };
}

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

function mount(node: ReactNode, api: ModuleClient, toggle = vi.fn(), locale?: 'tr' | 'en') {
  render(
    <AssistPanelContext.Provider value={{ open: false, toggle, close: vi.fn() }}>
      <LanguageProvider initialLanguage={locale ?? 'tr'}>
        <ModuleProvider
          value={{
            tenant: 'example-site',
            user: 'example-user',
            mode: 'example',
            client: api,
            ...(locale ? { locale } : {}),
          }}
        >
          <MemoryRouter initialEntries={['/', LEAVE_PATHS.create]} initialIndex={1}>
            <Routes>
              <Route path="*" element={node} />
            </Routes>
            <Where />
          </MemoryRouter>
        </ModuleProvider>
      </LanguageProvider>
    </AssistPanelContext.Provider>,
  );
  return { toggle };
}

afterEach(cleanup);

describe('Yeni izin talebi formu', () => {
  it('formun kendi adresi vardır ve menüde "Yeni izin talebi" adıyla durur', () => {
    const row = moduleRegistrations.find((m) => m.path === LEAVE_PATHS.create);
    expect(LEAVE_PATHS.create).toBe('/hr/new');
    expect(row?.label.tr).toBe('Yeni izin talebi');
    expect(row?.requires).toEqual(['Leave Application']);
  });

  it('"Kişi bilgisi" ve "İzin bilgisi" bölümleri ve alan kaynakları görünür', async () => {
    mount(<NewLeavePage />, client());
    expect(screen.getByRole('heading', { level: 1, name: 'Yeni izin talebi' })).toBeVisible();
    const person = screen.getByRole('region', { name: 'Kişi bilgisi' });
    expect(screen.getByRole('region', { name: 'İzin bilgisi' })).toBeVisible();
    expect(await within(person).findByDisplayValue('Örnek Kişi 1')).toBeVisible();
    expect(within(person).getByText('Personel kaydından geldi.')).toBeVisible();
    expect(within(person).getByText('İzin kayıtlarından hesaplandı.')).toBeVisible();
    // No type is selected. The label carries no type name.
    expect(within(person).getByLabelText('Kalan izin')).toHaveValue('14 gün');
    expect(screen.queryByLabelText('Kalan yıllık izin')).toBeNull();
    // The source of the fields the user types is also shown.
    expect(screen.getAllByText('Bu bilgiyi siz yazarsınız.').length).toBeGreaterThanOrEqual(3);
    expect(document.querySelector('select')).toBeNull();
  });

  it('üç düğme vardır: "Yardımcıyla yaz", "Vazgeç" ve "Talebi gönder"', () => {
    mount(<NewLeavePage />, client());
    for (const name of ['Yardımcıyla yaz', 'Vazgeç', 'Talebi gönder']) {
      expect(screen.getByRole('button', { name })).toBeVisible();
    }
  });

  it('"Yardımcıyla yaz" var olan yardımcı paneli açar', () => {
    const { toggle } = mount(<NewLeavePage />, client());
    const button = screen.getByRole('button', { name: 'Yardımcıyla yaz' });
    fireEvent.click(button);
    expect(toggle).toHaveBeenCalledWith(button);
  });

  it('"Vazgeç" önceki sayfaya döner', async () => {
    mount(<NewLeavePage />, client());
    fireEvent.click(screen.getByRole('button', { name: 'Vazgeç' }));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent(/^\/$/));
  });

  it('zorunlu alan boşsa hata alanın yanında yazar ve istek gitmez', async () => {
    const api = client();
    mount(<NewLeavePage />, api);
    fireEvent.click(screen.getByRole('button', { name: 'Talebi gönder' }));
    const start = screen.getByLabelText('Başlangıç tarihi');
    const end = screen.getByLabelText('Bitiş tarihi');
    expect(await screen.findByText('İzin türünü seçin.')).toBeVisible();
    expect(screen.getByText('Başlangıç tarihini yazın.')).toBeVisible();
    expect(screen.getByText('Bitiş tarihini yazın.')).toBeVisible();
    expect(start).toHaveAttribute('aria-invalid', 'true');
    expect(start).toHaveAccessibleDescription(/Başlangıç tarihini yazın\./);
    expect(end).toHaveAccessibleDescription(/Bitiş tarihini yazın\./);
    expect(api.createLeaveApplication).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'İzin türü' })).toHaveFocus());
  });

  it('bitiş tarihi başlangıçtan önceyse hata verir', async () => {
    mount(<NewLeavePage />, client());
    fireEvent.change(screen.getByLabelText('Başlangıç tarihi'), {
      target: { value: '2026-12-10' },
    });
    fireEvent.change(screen.getByLabelText('Bitiş tarihi'), { target: { value: '2026-12-09' } });
    fireEvent.click(screen.getByRole('button', { name: 'Talebi gönder' }));
    expect(await screen.findByText('Bitiş tarihi başlangıç tarihinden önce olamaz.')).toBeVisible();
  });

  it('dolu form klavyeyle gönderilir ve sunucuya doğru alanlar gider', async () => {
    const user = userEvent.setup();
    const api = client();
    mount(<NewLeavePage />, api);
    await screen.findByDisplayValue('Örnek Kişi 1');
    const type = screen.getByRole('combobox', { name: 'İzin türü' });
    await user.click(type);
    await user.click(await screen.findByTitle('Örnek Mazeret İzni'));
    await user.type(screen.getByLabelText('Başlangıç tarihi'), '2026-12-10');
    await user.type(screen.getByLabelText('Bitiş tarihi'), '2026-12-11');
    await user.type(screen.getByLabelText('Açıklama'), 'Aile işi.');
    screen.getByRole('button', { name: 'Talebi gönder' }).focus();
    await user.keyboard('{Enter}');
    await waitFor(() =>
      expect(api.createLeaveApplication).toHaveBeenCalledWith(
        {
          employee: 'ORNEK-CALISAN-01',
          leave_type: 'Örnek Mazeret İzni',
          from_date: '2026-12-10',
          to_date: '2026-12-11',
          description: 'Aile işi.',
        },
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      ),
    );
    expect(await screen.findByText(/Talebiniz gönderildi\. Kayıt: ORNEK-IZIN-0100/)).toBeVisible();
  });

  it('izin türü değişince kalan izin seçilen türe göre yeniden alınır', async () => {
    const user = userEvent.setup();
    let answer = (_value: unknown): void => undefined;
    const getLeaveRequestContext = vi.fn((query: { leave_type?: string }) =>
      query.leave_type
        ? new Promise<unknown>((resolve) => {
            answer = resolve;
          })
        : Promise.resolve(context),
    );
    mount(<NewLeavePage />, client({ getLeaveRequestContext }));
    const balance = screen.getByLabelText('Kalan izin');
    await waitFor(() => expect(balance).toHaveValue('14 gün'));
    await user.click(screen.getByRole('combobox', { name: 'İzin türü' }));
    await user.click(await screen.findByTitle('Örnek Mazeret İzni'));
    await waitFor(() =>
      expect(getLeaveRequestContext).toHaveBeenLastCalledWith(
        { leave_type: 'Örnek Mazeret İzni' },
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      ),
    );
    // The label carries the selected type's name.
    expect(balance).toHaveAccessibleName('Kalan örnek mazeret izni');
    // The previous type's value is hidden until the response arrives. The person's name stays in place.
    expect(balance).toHaveValue('—');
    expect(balance).toHaveAccessibleDescription('Kayıtlar yükleniyor.');
    expect(screen.getByDisplayValue('Örnek Kişi 1')).toBeVisible();
    answer({
      message: {
        ...context.message,
        leave_type: 'Örnek Mazeret İzni',
        leave_balance: 3,
        sources: { ...context.message.sources, leave_type: 'Leave Type' },
      },
    });
    await waitFor(() => expect(balance).toHaveValue('3 gün'));
    expect(balance).toHaveAccessibleDescription('İzin kayıtlarından hesaplandı.');
  });

  it('sunucu izin türünü önceden verirse etiket o türün adını taşır', async () => {
    const getLeaveRequestContext = vi.fn().mockResolvedValue({
      message: {
        ...context.message,
        leave_type: 'Örnek Yıllık İzin',
        sources: { ...context.message.sources, leave_type: 'Leave Type' },
      },
    });
    mount(<NewLeavePage />, client({ getLeaveRequestContext }));
    expect(await screen.findByLabelText('Kalan örnek yıllık izin')).toHaveValue('14 gün');
  });

  it('etiket kısaltmayı büyük harfle bırakır ve İngilizce ekranda da türü yazar', async () => {
    const user = userEvent.setup();
    mount(
      <NewLeavePage />,
      client({ listLeaveTypes: vi.fn().mockResolvedValue(['ORN Sample Leave']) }),
      vi.fn(),
      'en',
    );
    expect(await screen.findByLabelText('Remaining leave')).toBeVisible();
    await user.click(screen.getByRole('combobox', { name: 'Leave type' }));
    await user.click(await screen.findByTitle('ORN Sample Leave'));
    expect(await screen.findByLabelText('Remaining ORN sample leave')).toBeVisible();
  });

  it.each([
    ['FMLA/Medical Leave', 'Remaining FMLA/medical leave'],
    ['B2B-Partner Leave', 'Remaining B2B-partner leave'],
    ['Örnek Mazeret İzni', 'Remaining örnek mazeret izni'],
    ['ÖRN/İdari İzin', 'Remaining ÖRN/idari izin'],
    // An abbreviation containing punctuation counts as one piece.
    ['R&D Leave', 'Remaining R&D leave'],
    ['R&D/Medical Leave', 'Remaining R&D/medical leave'],
    ['R&D-Partner Leave', 'Remaining R&D-partner leave'],
    ['Partner-R&D Leave', 'Remaining partner-R&D leave'],
    ['S.S.K.-Partner Leave', 'Remaining S.S.K.-partner leave'],
    // Whatever sign follows an abbreviation, the abbreviation stays in capitals.
    ['R&D’s Leave', 'Remaining R&D’s leave'],
    ["R&D's Leave", "Remaining R&D's leave"],
    ['R&D(Partner) Leave', 'Remaining R&D(partner) leave'],
    ['R&D+Partner Leave', 'Remaining R&D+partner leave'],
    ['(R&D) Leave', 'Remaining (R&D) leave'],
    ['Partner_R&D Leave', 'Remaining partner_R&D leave'],
    // Letters with digits are also abbreviations. A lone single letter is not an abbreviation.
    ['Q4 Leave', 'Remaining Q4 leave'],
    ['I-9 Leave', 'Remaining I-9 leave'],
    ['4Q-Partner Leave', 'Remaining 4Q-partner leave'],
    ['X-Ray Leave', 'Remaining x-ray leave'],
    ['Type A Leave', 'Remaining type a leave'],
    ['Leave 2026', 'Remaining leave 2026'],
    ['S.S.K. Leave', 'Remaining S.S.K. leave'],
    ['COVID-19 Leave', 'Remaining COVID-19 leave'],
    ['Half-Day Leave', 'Remaining half-day leave'],
    // The server may send the name in NFD form. Then the dotted capital I (U+0130) becomes `I` plus a separate dot sign.
    ['I\u0307dari I\u0307zin', 'Remaining idari izin'],
    ['O\u0308rnek Mazeret I\u0307zni', 'Remaining örnek mazeret izni'],
  ])('İngilizce ekranda "%s" türü için etiket "%s" olur', async (type, label) => {
    const getLeaveRequestContext = vi.fn().mockResolvedValue({
      message: {
        ...context.message,
        leave_type: type,
        sources: { ...context.message.sources, leave_type: 'Leave Type' },
      },
    });
    mount(<NewLeavePage />, client({ getLeaveRequestContext }), vi.fn(), 'en');
    const balance = await screen.findByDisplayValue('14 days');
    // Exact equality is required. The test fails if an extra dot sign is left above a letter.
    expect(balance).toHaveAccessibleName(label);
  });

  it('Türkçe ekranda eğik çizgiyle ayrılan kısaltma büyük harfle kalır', async () => {
    const getLeaveRequestContext = vi.fn().mockResolvedValue({
      message: {
        ...context.message,
        leave_type: 'ÖRN/İdari İzin',
        sources: { ...context.message.sources, leave_type: 'Leave Type' },
      },
    });
    mount(<NewLeavePage />, client({ getLeaveRequestContext }));
    expect(await screen.findByLabelText('Kalan ÖRN/idari izin')).toHaveValue('14 gün');
  });

  it('Türkçe ekranda kesme işaretiyle ek alan kısaltma büyük harfle kalır', async () => {
    const getLeaveRequestContext = vi.fn().mockResolvedValue({
      message: {
        ...context.message,
        leave_type: 'R&D’nin İzni',
        sources: { ...context.message.sources, leave_type: 'Leave Type' },
      },
    });
    mount(<NewLeavePage />, client({ getLeaveRequestContext }));
    expect(await screen.findByLabelText('Kalan R&D’nin izni')).toHaveValue('14 gün');
  });

  it('Türkçe ekranda NFD biçimindeki ad ve noktalı kısaltma doğru yazılır', async () => {
    const getLeaveRequestContext = vi.fn().mockResolvedValue({
      message: {
        ...context.message,
        leave_type: 'AR&GE I\u0307dari I\u0307zin',
        sources: { ...context.message.sources, leave_type: 'Leave Type' },
      },
    });
    mount(<NewLeavePage />, client({ getLeaveRequestContext }));
    const balance = await screen.findByDisplayValue('14 gün');
    expect(balance).toHaveAccessibleName('Kalan AR&GE idari izin');
  });

  it('gönderim sürerken alanlar kilitlenir, hata gelince yeniden açılır', async () => {
    const user = userEvent.setup();
    let fail = (_reason: unknown): void => undefined;
    const createLeaveApplication = vi.fn(
      () =>
        new Promise<unknown>((_, reject) => {
          fail = reject;
        }),
    );
    mount(<NewLeavePage />, client({ createLeaveApplication }));
    await screen.findByDisplayValue('Örnek Kişi 1');
    const type = screen.getByRole('combobox', { name: 'İzin türü' });
    await user.click(type);
    await user.click(await screen.findByTitle('Örnek Mazeret İzni'));
    const start = screen.getByLabelText('Başlangıç tarihi');
    const end = screen.getByLabelText('Bitiş tarihi');
    const description = screen.getByLabelText('Açıklama');
    const send = screen.getByRole('button', { name: 'Talebi gönder' });
    fireEvent.change(start, { target: { value: '2026-12-10' } });
    fireEvent.change(end, { target: { value: '2026-12-11' } });
    // Enter in the date field submits the form. When the field locks, focus moves to the button.
    end.focus();
    fireEvent.submit(end);
    await waitFor(() => expect(createLeaveApplication).toHaveBeenCalledTimes(1));
    for (const field of [type, start, end, description]) expect(field).toBeDisabled();
    expect(send).toHaveFocus();
    fail(new Error('network'));
    await waitFor(() => expect(start).toBeEnabled());
    for (const field of [type, end, description]) expect(field).toBeEnabled();
    expect(screen.getByRole('alert')).toBeVisible();
    expect(start).toHaveValue('2026-12-10');
  });

  it('kişi kaydı yoksa form gönderilmez ve nedeni yazar', async () => {
    const api = client({
      getLeaveRequestContext: vi.fn().mockResolvedValue({
        message: {
          employee: null,
          employee_name: null,
          leave_type: null,
          leave_balance: null,
          sources: { employee: null, employee_name: null, leave_type: null, leave_balance: null },
        },
      }),
    });
    mount(<NewLeavePage />, api);
    expect(await screen.findByText('Hesabınıza bağlı personel kaydı bulunamadı.')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Talebi gönder' }));
    expect(api.createLeaveApplication).not.toHaveBeenCalled();
  });
});

describe('İzin listesi', () => {
  it('"Yeni talep" bağlantısı forma gider', async () => {
    mount(<LeavePage />, client({ listLeaveApplications: vi.fn().mockResolvedValue([]) }));
    fireEvent.click(screen.getByRole('link', { name: 'Yeni talep' }));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/hr/new'));
  });
});
