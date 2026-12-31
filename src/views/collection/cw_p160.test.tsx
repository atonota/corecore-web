import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { CollectionView } from './CollectionView';
import { createDefinition } from './model';
import { readQuery, toListRequest } from './query';
import { sampleDefinition, sampleMeta } from './sample';
import { LAZY_VIEW } from './test-support/api';
import { render } from './test-support/render';
import type { CollectionDefinition, ListRequest } from './types';

/** A record type with a start date, like the Frappe Event type (`starts_on`). */
const datedDefinition = createDefinition(
  {
    ...sampleMeta,
    schema: {
      ...sampleMeta.schema,
      fields: [
        ...sampleMeta.schema.fields,
        {
          fieldname: 'starts_on',
          fieldtype: 'Date',
          label: 'Başlangıç',
          component: 'DatePicker',
          in_list_view: true,
          read_only: true,
          sensitivity: 'standard',
        },
      ],
    },
  },
  { label: 'Etkinlikler', startField: 'starts_on' },
);
/** The same type with a Datetime start, as `starts_on` is in the Frappe Event type. */
const datetimeDefinition: CollectionDefinition = {
  ...datedDefinition,
  columns: datedDefinition.columns.map((field) =>
    field.fieldname === 'starts_on' ? { ...field, fieldtype: 'Datetime' } : field,
  ),
};
const rows = [
  { name: 'E-2', title: 'İkinci toplantı', status: 'Açık', starts_on: '2026-12-05' },
  { name: 'E-1', title: 'İlk toplantı', status: 'Açık', starts_on: '2026-12-02' },
  { name: 'E-3', title: 'Aynı gün', status: 'Açık', starts_on: '2026-12-05' },
];
function Address() {
  return <output aria-label="Adres">{useLocation().search}</output>;
}
function mount(definition: CollectionDefinition, search: string) {
  const list = vi.fn((_request: ListRequest) =>
    Promise.resolve({ data: rows, hasNextPage: false }),
  );
  render(
    <MemoryRouter initialEntries={['/' + search]}>
      <CollectionView definition={definition} source={{ list }} enableExperimentalCollectionViews />
      <Address />
    </MemoryRouter>,
  );
  return list;
}
async function viewOptions() {
  fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Görünüm' }));
  await screen.findAllByRole('option');
  return document.querySelectorAll('.ant-select-item-option');
}

describe('CW-P160 calendar view of dated records', () => {
  it('reads the calendar view and date range only for a type with a start field', () => {
    const address = new URLSearchParams('view=calendar&from=2026-12-01&to=2026-12-31');
    const query = readQuery(address, datedDefinition);
    expect(query).toMatchObject({ view: 'calendar', from: '2026-12-01', to: '2026-12-31' });
    expect(toListRequest(datedDefinition, query).filters).toEqual([
      ['starts_on', '>=', '2026-12-01'],
      ['starts_on', '<=', '2026-12-31'],
    ]);
    expect(readQuery(address, sampleDefinition)).toMatchObject({ view: 'table', from: '', to: '' });
    expect(readQuery(new URLSearchParams('from=2026-02-30'), datedDefinition).from).toBe('');
  });

  it('hides the calendar option when the type has no start field', async () => {
    mount(sampleDefinition, '');
    const options = await viewOptions();
    expect([...options].map((option) => option.textContent)).not.toContain('Takvim');
  });

  it('keeps the date range and filters when switching between list and calendar', async () => {
    const list = mount(datedDefinition, '?filter=status&value=A%C3%A7%C4%B1k');
    await screen.findByText('E-1');
    fireEvent.change(screen.getByLabelText('Başlangıç tarihi'), {
      target: { value: '2026-12-01' },
    });
    fireEvent.change(screen.getByLabelText('Bitiş tarihi'), { target: { value: '2026-12-31' } });
    await viewOptions();
    fireEvent.click(await screen.findByTitle('Takvim'));
    await waitFor(() => {
      expect(document.querySelector('[data-view="calendar"]')).toBeInTheDocument();
    }, LAZY_VIEW);
    const expected = [
      ['status', '=', 'Açık'],
      ['starts_on', '>=', '2026-12-01'],
      ['starts_on', '<=', '2026-12-31'],
    ];
    expect(list.mock.calls.at(-1)?.[0].filters).toEqual(expected);
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Görünüm' }));
    fireEvent.click(await screen.findByTitle('Tablo'));
    await screen.findByRole('table');
    const address = new URLSearchParams(screen.getByLabelText('Adres').textContent ?? '');
    expect(address.get('from')).toBe('2026-12-01');
    expect(address.get('to')).toBe('2026-12-31');
    expect(address.get('value')).toBe('Açık');
    expect(list.mock.calls.at(-1)?.[0].filters).toEqual(expected);
  });

  it('shows an accessible agenda grouped by day in date order', async () => {
    mount(datedDefinition, '?view=calendar');
    const agenda = await screen.findByRole('list', { name: 'Gündem' }, LAZY_VIEW);
    const days = within(agenda).getAllByRole('heading', { level: 3 });
    expect(days.map((day) => day.textContent)).toEqual([
      '2 Aralık 2026 Çarşamba',
      '5 Aralık 2026 Cumartesi',
    ]);
    const second = days[1]?.closest('li') as HTMLElement;
    expect(
      within(second)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['İkinci toplantı', 'Aynı gün']);
  });

  it('covers the whole end day and groups datetime starts by day', async () => {
    const query = readQuery(
      new URLSearchParams('from=2026-12-01&to=2026-12-31'),
      datetimeDefinition,
    );
    expect(toListRequest(datetimeDefinition, query).filters).toEqual([
      ['starts_on', '>=', '2026-12-01'],
      ['starts_on', '<=', '2026-12-31 23:59:59'],
    ]);
    const list = vi.fn((_request: ListRequest) =>
      Promise.resolve({
        data: rows.map((row) => ({ ...row, starts_on: row.starts_on + ' 09:30:00' })),
        hasNextPage: false,
      }),
    );
    render(
      <MemoryRouter initialEntries={['/?view=calendar']}>
        <CollectionView
          definition={datetimeDefinition}
          source={{ list }}
          enableExperimentalCollectionViews
        />
      </MemoryRouter>,
    );
    const agenda = await screen.findByRole('list', { name: 'Gündem' }, LAZY_VIEW);
    expect(within(agenda).getAllByRole('heading', { level: 3 })).toHaveLength(2);
    expect(screen.queryByText(/başlangıç tarihi eksik/)).not.toBeInTheDocument();
  });
});
