import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { LanguageProvider } from '@/app/locale';

import { AssistPanel } from './AssistPanel';

const STEPS = ['Niyet', 'Plan', 'Önizleme', 'Onay', 'Uygulama', 'Geri alma önerisi'];
const MODES = ['Sor', 'Ara', 'Taslak hazırla', 'İşlem yap'];

function renderPanel() {
  return render(
    <LanguageProvider initialLanguage="tr">
      <AssistPanel
        open
        mode="dock"
        onClose={vi.fn()}
        panelRef={{ current: null }}
        closeRef={() => undefined}
      />
    </LanguageProvider>,
  );
}

const panel = () => screen.getByRole('complementary', { name: 'Asistan' });

describe('yardımcı paneldeki örnek akış (AJA-4330)', () => {
  it('altı adımı sırayla gösterir', () => {
    renderPanel();
    const list = within(panel()).getByRole('list', { name: 'Örnek akışın adımları' });
    const headings = within(list)
      .getAllByRole('heading', { level: 3 })
      .map((h) => h.textContent);
    expect(headings).toEqual(STEPS);
  });

  it('üstte "Örnek" işaretini ve sunucu notunu gösterir', () => {
    renderPanel();
    const p = panel();
    expect(within(p).getByText('Örnek', { exact: true })).toBeInTheDocument();
    expect(
      within(p).getByText('Örnek akış. Olaylar sunucudan gelmedi.', { exact: true }),
    ).toBeInTheDocument();
  });

  it('sahte ilerleme göstermez', () => {
    renderPanel();
    const p = panel();
    expect(within(p).queryByRole('progressbar')).toBeNull();
    expect(p.querySelector('.ant-spin, [aria-busy="true"]')).toBeNull();
    const text = p.textContent ?? '';
    expect(text).not.toMatch(/%|çalışıyor|yazıyor/i);
  });

  it('hiçbir düğme işlem yapmaz: işlem düğmeleri kapalıdır', () => {
    renderPanel();
    const p = panel();
    for (const name of ['Onayla', 'Reddet', 'Geri almayı öner']) {
      expect(within(p).getByRole('button', { name })).toBeDisabled();
    }
    // The only active button is the close button.
    const active = within(p)
      .getAllByRole('button')
      .filter((b) => !(b as HTMLButtonElement).disabled);
    expect(active.map((b) => b.getAttribute('aria-label'))).toEqual(['Asistanı kapat']);
  });

  it('kip seçeneklerini taslaktaki adlarla gösterir, "İşlem yap" seçilidir', async () => {
    renderPanel();
    const group = within(panel()).getByRole('radiogroup', { name: 'Kip' });
    const radios = within(group).getAllByRole('radio');
    expect(radios.map((r) => r.closest('label')?.textContent)).toEqual(MODES);
    expect(within(group).getByRole('radio', { name: 'İşlem yap' })).toBeChecked();
    await userEvent.click(within(group).getByRole('radio', { name: 'Sor' }));
    expect(within(group).getByRole('radio', { name: 'Sor' })).toBeChecked();
  });

  it('kabuk içerik verirse örnek akış görünmez', () => {
    render(
      <AssistPanel
        open
        mode="dock"
        onClose={vi.fn()}
        panelRef={{ current: null }}
        closeRef={() => undefined}
      >
        <p>Gerçek içerik</p>
      </AssistPanel>,
    );
    expect(screen.queryByText('Örnek', { exact: true })).toBeNull();
    expect(screen.getByText('Gerçek içerik')).toBeInTheDocument();
  });
});
