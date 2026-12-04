/**
 * Control texts come from the translation catalogue (AJA-2951, IC-1).
 * The dropdown search box and the switch state text are written in the screen language.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { describe, expect, it } from 'vitest';

import { ThemeModeProvider } from '@/app';
import { LanguageProvider } from '@/app/locale';

import { Dropdown, Switch } from '.';
import type { DropdownItem } from '.';

const items: DropdownItem[] = [
  { key: 'edit', label: 'Düzenle' },
  { key: 'copy', label: 'Kopyala' },
];

function inLanguage(language: string, node: ReactElement) {
  return render(
    <LanguageProvider initialLanguage={language}>
      <ThemeModeProvider initialChoice="light">{node}</ThemeModeProvider>
    </LanguageProvider>,
  );
}

function openSearchable(language: string, searchLabel?: string) {
  inLanguage(
    language,
    <Dropdown
      label="Menü"
      style="searchable"
      items={items}
      onSelect={() => undefined}
      {...(searchLabel ? { searchLabel } : {})}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Menü' }));
}

describe('açılır menünün arama kutusu', () => {
  it('İngilizce ekranda adı İngilizcedir', () => {
    openSearchable('en');
    expect(screen.getByRole('textbox')).toHaveAttribute('aria-label', 'Search the menu');
  });

  it('Türkçe ekranda adı değişmez', () => {
    openSearchable('tr');
    expect(screen.getByRole('textbox')).toHaveAttribute('aria-label', 'Menüde ara');
  });

  it('çağıranın verdiği ad katalogdaki adın önüne geçer', () => {
    openSearchable('en', 'Search actions');
    expect(screen.getByRole('textbox')).toHaveAttribute('aria-label', 'Search actions');
  });
});

describe('anahtarın durum metni', () => {
  it('İngilizce ekranda İngilizce yazar', () => {
    inLanguage('en', <Switch aria-label="Enabled" />);
    const control = screen.getByRole('switch');
    expect(control.querySelector('.ant-switch-inner-checked')).toHaveTextContent(/^On$/);
    expect(control.querySelector('.ant-switch-inner-unchecked')).toHaveTextContent(/^Off$/);
  });

  it('Türkçe ekranda “Açık” ve “Kapalı” yazar', () => {
    inLanguage('tr', <Switch aria-label="Etkin" />);
    const control = screen.getByRole('switch');
    expect(control.querySelector('.ant-switch-inner-checked')).toHaveTextContent(/^Açık$/);
    expect(control.querySelector('.ant-switch-inner-unchecked')).toHaveTextContent(/^Kapalı$/);
  });

  it('çağıranın verdiği metin katalogdaki metnin önüne geçer', () => {
    inLanguage('en', <Switch aria-label="Enabled" checkedChildren="Yes" unCheckedChildren="No" />);
    const control = screen.getByRole('switch');
    expect(control.querySelector('.ant-switch-inner-checked')).toHaveTextContent(/^Yes$/);
    expect(control.querySelector('.ant-switch-inner-unchecked')).toHaveTextContent(/^No$/);
  });
});
