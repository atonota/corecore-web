// CW-P41: the shared screen state is masked at the source and written to the share channel.
// The tests render the real call sites: the shell list route and the record route.
// The share channel is a fake (memory) channel. No Hocuspocus server is contacted.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

import type { ApiClient } from '@/api';
import RecordRoute from '@/app/RecordRoute';
import { createDefinition } from '@/views/collection/model';
import type { CollectionSource, ListRequest } from '@/views/collection';

import CollectionRoute from './pages/CollectionRoute';
import {
  createMemoryShareChannel,
  createSupportSession,
  ScreenShareProvider,
  type SharedScreenState,
} from './screen-share';
import { ViewDataProvider, type ShellViewData } from './view-data';

const IBAN = 'TR330006100519786457841326';
const TCKN = '10000000146';
const SALARY = 98765;
const SECRET_NOTE = 'gizli-not-degeri';

const accountMeta = {
  catalog_version: 2,
  child_tables: {},
  meta_hash: 'a'.repeat(64),
  perm_version: 'b'.repeat(64),
  mobile_cache_allowed: false,
  schema: {
    name: 'Ornek Hesap',
    module: 'Ornek',
    sensitivity: 'standard',
    title_field: 'title',
    search_fields: 'title',
    sort_field: null,
    support_mask_fields: ['ozel_not'],
    fields: [
      field('title', 'Data', 'Başlık', { in_list_view: true, reqd: true }),
      field('iban', 'Data', 'IBAN', { in_list_view: true }),
      field('tc_kimlik_no', 'Data', 'T.C. kimlik numarası', { in_list_view: true }),
      field('aylik_tutar', 'Currency', 'Aylık tutar', { in_list_view: true, permlevel: 1 }),
      field('ozel_not', 'Data', 'Not', { in_list_view: true }),
      field('durum', 'Select', 'Durum', {
        in_list_view: true,
        in_standard_filter: true,
        choices: [
          { value: 'Açık', label: 'Açık' },
          { value: 'Kapalı', label: 'Kapalı' },
        ],
      }),
    ],
  },
};

function field(fieldname: string, fieldtype: string, label: string, more: object = {}) {
  return {
    fieldname,
    fieldtype,
    label,
    component: fieldtype === 'Select' ? 'select' : fieldtype === 'Currency' ? 'currency' : 'input',
    read_only: false,
    sensitivity: 'standard',
    ...more,
  };
}

const record = {
  name: 'HESAP-0001',
  modified: '2026-12-26 10:00:00.000000',
  docstatus: 0,
  title: 'Örnek hesap',
  iban: IBAN,
  tc_kimlik_no: TCKN,
  aylik_tutar: SALARY,
  ozel_not: SECRET_NOTE,
  durum: 'Açık',
};

function setup(status: 'approved' | 'idle' = 'approved') {
  const channel = createMemoryShareChannel();
  const session = createSupportSession();
  if (status === 'approved') {
    session.request();
    session.approve();
  }
  const wrap = (children: ReactNode) =>
    createElement(ScreenShareProvider, { enabled: true, session, openChannel: () => channel }, [
      children,
    ]);
  return { channel, session, wrap };
}

function recordApi(): Pick<ApiClient, 'requestDocument'> {
  return {
    requestDocument: async ({ path }) => ({
      ok: true,
      status: 200,
      etag: undefined,
      body: path.includes('get_doctype') ? { message: accountMeta } : { data: record },
    }),
  };
}

const lastWith = (records: readonly SharedScreenState[], key: 'list' | 'record') =>
  [...records].reverse().find((state) => state[key]);

describe('CW-P41 shared screen state', () => {
  it('CW-P41-A: the record form sends no IBAN, identity number, salary or listed field value', async () => {
    const { channel, wrap } = setup();
    render(
      createElement(
        MemoryRouter,
        { initialEntries: ['/ornek/ornek-hesap/HESAP-0001'] },
        wrap(
          createElement(RecordRoute, {
            api: recordApi(),
            module: 'ornek',
            doctype: 'ornek-hesap',
            name: 'HESAP-0001',
          }),
        ),
      ),
    );
    await waitFor(() => expect(lastWith(channel.records, 'record')?.record?.draft).toBeDefined());
    const shared = lastWith(channel.records, 'record')?.record;
    expect(shared?.draft).toMatchObject({ title: 'Örnek hesap', durum: 'Açık' });
    expect(shared?.masked).toEqual(
      expect.arrayContaining(['iban', 'tc_kimlik_no', 'aylik_tutar', 'ozel_not']),
    );
    const sent = JSON.stringify(channel.records);
    for (const secret of [IBAN, TCKN, String(SALARY), SECRET_NOTE]) {
      expect(sent).not.toContain(secret);
    }

    // A user edit reaches the draft. The edited IBAN is not sent either.
    const iban = await screen.findByRole('textbox', { name: /IBAN/ });
    fireEvent.change(iban, { target: { value: 'TR000000000000000000000001' } });
    const title = screen.getByRole('textbox', { name: /Başlık/ });
    fireEvent.change(title, { target: { value: 'Yeni başlık' } });
    await waitFor(() =>
      expect(lastWith(channel.records, 'record')?.record?.draft['title']).toBe('Yeni başlık'),
    );
    expect(JSON.stringify(channel.records)).not.toContain('TR000000000000000000000001');
  });

  it('CW-P41-B: after the session ends nothing new is written to the channel', async () => {
    const { channel, session, wrap } = setup();
    const source = listSource();
    mountList(wrap, source);
    await waitFor(() => expect(lastWith(channel.records, 'list')?.list?.rows).toHaveLength(2));
    expect(channel.closed).toBe(false);

    act(() => session.end());
    expect(channel.closed).toBe(true);
    const count = channel.records.length;

    await changeFilter('Kapalı');
    await screen.findByText('HESAP-0003');
    fireEvent.scroll(window);
    expect(channel.records).toHaveLength(count);
  });

  it('CW-P41-C: a filter change sends the new filter and a masked row summary', async () => {
    const { channel, wrap } = setup();
    mountList(wrap, listSource());
    await waitFor(() => expect(lastWith(channel.records, 'list')?.list?.rows).toHaveLength(2));

    await changeFilter('Kapalı');
    await waitFor(() =>
      expect(lastWith(channel.records, 'list')?.list?.filter).toEqual({
        field: 'durum',
        value: 'Kapalı',
      }),
    );
    const list = lastWith(channel.records, 'list')?.list;
    expect(list?.route).toBe('/ornek/ornek-hesap');
    expect(list?.rows).toEqual([
      { name: 'HESAP-0003', values: { title: 'Kapalı hesap', durum: 'Kapalı' } },
    ]);
    expect(list?.masked).toEqual(
      expect.arrayContaining(['iban', 'tc_kimlik_no', 'aylik_tutar', 'ozel_not']),
    );
    const sent = JSON.stringify(channel.records);
    for (const secret of [IBAN, TCKN, String(SALARY), SECRET_NOTE]) {
      expect(sent).not.toContain(secret);
    }
  });

  it('writes nothing before the support session is approved', async () => {
    const { channel, session, wrap } = setup('idle');
    mountList(wrap, listSource());
    await screen.findByText('HESAP-0001');
    expect(channel.records).toHaveLength(0);
    session.request();
    expect(channel.records).toHaveLength(0);
  });

  it('writes nothing while the setting is off', async () => {
    const channel = createMemoryShareChannel();
    const session = createSupportSession();
    session.request();
    session.approve();
    mountList(
      (children) =>
        createElement(
          ScreenShareProvider,
          { enabled: false, session, openChannel: () => channel },
          [children],
        ),
      listSource(),
    );
    await screen.findByText('HESAP-0001');
    expect(channel.records).toHaveLength(0);
    expect(screen.queryByRole('region', { name: /Destek/ })).not.toBeInTheDocument();
  });

  it('shows the operator cursor and highlight on the customer screen', async () => {
    const { channel, wrap } = setup();
    mountList(wrap, listSource());
    await screen.findByText('HESAP-0001');
    act(() => channel.sendOperator({ x: 0.5, y: 0.25, highlight: 'durum' }));
    const cursor = await screen.findByTestId('share-operator-cursor');
    expect(cursor).toHaveAccessibleName('Destek görevlisinin imleci');
    expect(cursor.style.getPropertyValue('--share-x')).toBe('50%');
    act(() => channel.sendOperator(null));
    expect(screen.queryByTestId('share-operator-cursor')).not.toBeInTheDocument();
  });
});

function listSource(): CollectionSource {
  const rows = [
    record,
    { ...record, name: 'HESAP-0002', title: 'İkinci hesap' },
    { ...record, name: 'HESAP-0003', title: 'Kapalı hesap', durum: 'Kapalı' },
  ];
  return {
    list: async (request: ListRequest) => {
      const filtered = rows.filter((row) =>
        request.filters.every(([key, , value]) => String(row[key as keyof typeof row]) === value),
      );
      return {
        data: filtered.map((row) =>
          Object.fromEntries(request.fields.map((key) => [key, row[key as keyof typeof row]])),
        ),
        hasNextPage: false,
      };
    },
  };
}

function mountList(wrap: (children: ReactNode) => ReactNode, source: CollectionSource) {
  const definition = createDefinition(accountMeta, { label: 'Hesaplar' });
  const data: ShellViewData = {
    collection: { loadDefinition: () => Promise.resolve(definition), source },
  };
  return render(
    createElement(
      MemoryRouter,
      { initialEntries: ['/ornek/ornek-hesap'] },
      createElement(
        ViewDataProvider,
        { value: data },
        wrap(
          createElement(
            Routes,
            null,
            createElement(Route, {
              path: '/:module/:doctype',
              element: createElement(CollectionRoute),
            }),
          ),
        ),
      ),
    ),
  );
}

async function changeFilter(label: string) {
  const filter = await screen.findByRole('combobox', { name: /Durum/ });
  fireEvent.mouseDown(filter);
  const listbox = await screen.findByRole('listbox');
  const option = within(document.body)
    .getAllByText(label)
    .find((node) => node.closest('.ant-select-item-option'));
  expect(listbox).toBeInTheDocument();
  if (!option) throw new Error(`Missing option ${label}`);
  fireEvent.click(option);
}
