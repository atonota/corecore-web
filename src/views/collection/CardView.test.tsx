import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

import { render } from './test-support/render';
import { CardView } from './CardView';
import { sampleDefinition } from './sample';
import type { CollectionRow } from './types';

const rows: CollectionRow[] = [
  { name: 'ORNEK-0001', title: 'Örnek veri 1', status: 'Açık', amount: 12 },
  { name: 'ORNEK-0002', title: 'Örnek veri 2', status: 'Kapalı', amount: 30 },
];

function PathProbe() {
  const { pathname } = useLocation();
  return <output data-testid="path">{pathname}</output>;
}

function mount(initialEntry = '/kayit/ORNEK-0001') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <CardView
        definition={sampleDefinition}
        rows={rows}
        selecting={false}
        selected={[]}
        onSelect={() => undefined}
        recordHref={(name) => '/kayit/' + name}
      />
      <PathProbe />
    </MemoryRouter>,
  );
}

describe('CW-P1 phone list', () => {
  it('opens a sheet with every field of the row and closes it with the close button', async () => {
    mount();
    const list = screen.getByRole('list');
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.queryByRole('table')).toBeNull();
    const open = within(within(list).getAllByRole('listitem')[0] as HTMLElement).getByRole(
      'button',
      { name: 'Örnek veri 1' },
    );
    expect(open.getAttribute('aria-haspopup')).toBe('dialog');
    fireEvent.click(open);
    const sheet = screen.getByRole('dialog', { name: 'Örnek veri 1' });
    const terms = within(sheet)
      .getAllByRole('term')
      .map((term) => term.textContent);
    expect(terms).toEqual(sampleDefinition.columns.map((field) => field.label));
    expect(within(sheet).getByText('ORNEK-0001')).toBeTruthy();
    expect(within(sheet).getByRole('link', { name: 'Kaydı aç' }).getAttribute('href')).toBe(
      '/kayit/ORNEK-0001',
    );
    fireEvent.click(within(sheet).getByRole('button', { name: 'Kapat' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(document.activeElement).toBe(open);
  });

  it('closes the sheet with Escape', async () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Örnek veri 2' }));
    const sheet = screen.getByRole('dialog', { name: 'Örnek veri 2' });
    // The browser sends `cancel` to a modal dialog when Escape is pressed.
    fireEvent(sheet, new Event('cancel', { cancelable: true }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('closes the sheet when open-record link is clicked so it does not cover the opened record', () => {
    mount('/kayit/ORNEK-0001');
    fireEvent.click(screen.getByRole('button', { name: 'Örnek veri 2' }));
    const sheet = screen.getByRole('dialog', { name: 'Örnek veri 2' });
    fireEvent.click(within(sheet).getByRole('link', { name: 'Kaydı aç' }));
    expect(screen.getByTestId('path')).toHaveTextContent('/kayit/ORNEK-0002');
    expect(screen.queryByRole('dialog')).toBeNull();

    // Opening the already-open record from its own sheet closes the sheet too.
    fireEvent.click(screen.getByRole('button', { name: 'Örnek veri 2' }));
    const sameSheet = screen.getByRole('dialog', { name: 'Örnek veri 2' });
    fireEvent.click(within(sameSheet).getByRole('link', { name: 'Kaydı aç' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
