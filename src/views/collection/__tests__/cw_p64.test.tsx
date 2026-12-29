import { fireEvent, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { render } from '../test-support/render';
import { CollectionView } from '../CollectionView';
import { mockServer } from '@/mocks/node';
import { mockState, resetMockState } from '@/mocks/handlers';
import { sampleDefinition } from '../sample';
import { sampleSource } from '../test-support/api';
import type { CollectionSource } from '../types';

const APPROVE_NOTE =
  'Toplu onay henüz bağlı değil. Seçili kayıtları silebilir veya seçimi kaldırabilirsiniz.';
const NO_ACTION_NOTE = 'Toplu işlemler henüz bağlı değil. Seçim kayıtları değiştirmez.';

function mount(source: CollectionSource = sampleSource()) {
  return render(
    <MemoryRouter>
      <CollectionView definition={sampleDefinition} source={source} />
    </MemoryRouter>,
  );
}
async function openSelection() {
  await screen.findByText('ORNEK-0001');
  const toggle = screen.getByRole('button', { name: 'Seç' });
  fireEvent.click(toggle);
  return toggle;
}
beforeAll(() => {
  mockServer.listen({ onUnhandledFrame: 'error' });
});
afterEach(() => {
  mockServer.resetHandlers();
  resetMockState();
});
afterAll(() => {
  mockServer.close();
});

describe('CW-P64 unconnected bulk approval', () => {
  it('A: states the constraint before a record is selected and asks for no approval review', async () => {
    mount();
    const toggle = await openSelection();
    // The constraint is readable as soon as selection mode opens, before any row is picked.
    const note = screen.getByText(APPROVE_NOTE);
    expect(toggle).toHaveAccessibleDescription(APPROVE_NOTE);
    fireEvent.click(screen.getByRole('checkbox', { name: 'ORNEK-0001 seç' }));
    const bar = screen.getByRole('region', { name: 'Toplu işlem' });
    expect(bar).toHaveAccessibleDescription(APPROVE_NOTE);
    expect(note).toBeVisible();
    expect(within(bar).queryByRole('button', { name: /onayla/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Toplu işlem önizlemesi' })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: 'Önizlemeyi okudum.' })).toBeNull();
    // Delete and clear stay available.
    expect(within(bar).getByRole('button', { name: 'Seçilenleri sil' })).toBeEnabled();
    expect(within(bar).getByRole('button', { name: 'Seçimi kaldır' })).toBeEnabled();
  });

  it('B: without any connected action the bar explains the limit and writes nothing', async () => {
    const list = vi.fn(sampleSource().list);
    mount({ list });
    await openSelection();
    expect(screen.getByRole('button', { name: 'Seç' })).toHaveAccessibleDescription(NO_ACTION_NOTE);
    fireEvent.click(screen.getByRole('checkbox', { name: 'ORNEK-0001 seç' }));
    const calls = list.mock.calls.length;
    const bar = screen.getByRole('region', { name: 'Toplu işlem' });
    expect(bar).toHaveAccessibleDescription(NO_ACTION_NOTE);
    expect(
      within(bar)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Seçimi kaldır']);
    expect(screen.queryByText(/onaylandı|silindi|başarı/i)).toBeNull();
    expect(list.mock.calls.length).toBe(calls);
    expect(mockState.records.has('ORNEK-0001')).toBe(true);
  });

  it('C: cancelling the delete preview keeps the record and returns focus to the opener', async () => {
    mount();
    await openSelection();
    fireEvent.click(screen.getByRole('checkbox', { name: 'ORNEK-0001 seç' }));
    const opener = screen.getByRole('button', { name: 'Seçilenleri sil' });
    fireEvent.click(opener);
    const preview = screen.getByRole('region', { name: 'Toplu işlem önizlemesi' });
    expect(preview).toHaveTextContent('1 kayıt silinir: ORNEK-0001.');
    fireEvent.click(within(preview).getByRole('button', { name: 'Vazgeç' }));
    expect(screen.queryByRole('region', { name: 'Toplu işlem önizlemesi' })).toBeNull();
    expect(opener).toHaveFocus();
    expect(mockState.records.has('ORNEK-0001')).toBe(true);
    expect(screen.getByText('ORNEK-0001')).toBeInTheDocument();
  });
});
