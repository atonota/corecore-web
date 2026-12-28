/** The record form follows the theme of the app, also while the user writes. */
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ThemeModeProvider } from '@/app/ThemeModeProvider';
import { useThemeMode } from '@/app/theme-mode';

import { RecordView, type RecordViewProps } from '../RecordView';
import type { DocTypeMeta, RecordDataAdapter } from '../types';

const META: DocTypeMeta = {
  schema: {
    name: 'Note',
    module: 'Demo',
    sensitivity: 'standard',
    fields: [
      {
        fieldname: 'subject',
        fieldtype: 'Data',
        label: 'Subject',
        read_only: false,
        component: 'input',
        sensitivity: 'standard',
      },
    ],
    title_field: null,
    search_fields: '',
    sort_field: null,
  },
  child_tables: {},
  catalog_version: 2,
  meta_hash: 'aaaa',
  perm_version: 'bbbb',
  mobile_cache_allowed: false,
};
const adapter = {
  getDocTypeMeta: () => Promise.resolve(META),
  getRecord: () => Promise.resolve({ name: 'N-1', docstatus: 0, subject: '' }),
  saveRecord: vi.fn(),
  searchLink: vi.fn(),
} as unknown as RecordDataAdapter;
const view = (over: Partial<RecordViewProps> = {}) => (
  <RecordView doctype="Note" name="N-1" locale="en" adapter={adapter} {...over} />
);
const theme = (container: HTMLElement) =>
  container.querySelector('.rv-root')?.getAttribute('data-theme');

describe('kayıt formunun teması', () => {
  it('tema form açıkken değişince form da değişir; yazı ve odak kalır', async () => {
    let setChoice!: ReturnType<typeof useThemeMode>['setChoice'];
    function Grab() {
      setChoice = useThemeMode().setChoice;
      return null;
    }
    const { container } = render(
      <ThemeModeProvider initialChoice="dark">
        <Grab />
        {view()}
      </ThemeModeProvider>,
    );
    const subject = await screen.findByRole('textbox', { name: /Subject/ });
    expect(theme(container)).toBe('dark');
    await userEvent.type(subject, 'Half a sen');
    for (const next of ['light', 'dark'] as const) {
      act(() => setChoice(next));
      expect(theme(container)).toBe(next);
      expect(screen.getByRole('textbox', { name: /Subject/ })).toBe(subject);
      expect(subject).toHaveValue('Half a sen');
      expect(subject).toHaveFocus();
    }
  });

  it('uygulama dışında form açık temadadır; verilen tema önce gelir', async () => {
    const { container, rerender } = render(view());
    await screen.findByRole('textbox', { name: /Subject/ });
    expect(theme(container)).toBe('light');
    rerender(
      <ThemeModeProvider initialChoice="dark">{view({ themeMode: 'light' })}</ThemeModeProvider>,
    );
    expect(theme(container)).toBe('light');
  });
});
