/** CW-P191: a new form definition keeps the layout and the draft, but not a field the role lost. */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { RecordView } from '../RecordView';
import type { DocField, DocTypeMeta, RecordDataAdapter } from '../types';

const field = (fieldname: string, fieldtype: string, label: string): DocField => ({
  fieldname,
  fieldtype,
  label,
  read_only: false,
  component: fieldtype.toLowerCase(),
  sensitivity: 'standard',
});

const BASE = [
  field('main_tab', 'Tab Break', 'Main'),
  field('title', 'Data', 'Title'),
  field('more_tab', 'Tab Break', 'More'),
  { ...field('details', 'Section Break', 'Details'), collapsible: true },
  field('note', 'Small Text', 'Note'),
  field('extra', 'Section Break', 'Extra'),
  field('code', 'Data', 'Code'),
];

function metaWith(fields: DocField[], hash: string): DocTypeMeta {
  return {
    schema: {
      name: 'Visit',
      module: 'Demo',
      sensitivity: 'standard',
      title_field: null,
      search_fields: '',
      sort_field: null,
      fields,
    },
    child_tables: {},
    catalog_version: 2,
    meta_hash: hash,
    perm_version: hash,
    mobile_cache_allowed: false,
  };
}

const STORED = { name: 'K-1', modified: 'v1', docstatus: 0 as const, title: 'Stored', code: '' };

/** Opens the form. `refresh` gives it a newer form definition through a new adapter, as the route does. */
async function open() {
  const saveRecord = vi.fn<RecordDataAdapter['saveRecord']>(({ data }) =>
    Promise.resolve({ ...STORED, ...data, modified: 'v2' }),
  );
  const adapterFor = (meta: DocTypeMeta): RecordDataAdapter => ({
    getDocTypeMeta: () => Promise.resolve(meta),
    getRecord: () => Promise.resolve(STORED),
    saveRecord,
    searchLink: () => Promise.resolve([]),
  });
  const view = (meta: DocTypeMeta) => (
    <RecordView doctype="Visit" name="K-1" locale="en" adapter={adapterFor(meta)} />
  );
  const { rerender } = render(view(metaWith(BASE, 'a')));
  await screen.findByRole('textbox', { name: /^Title/ });
  return {
    saveRecord,
    user: userEvent.setup(),
    refresh: (fields: DocField[], hash: string) => rerender(view(metaWith(fields, hash))),
  };
}

const code = () => screen.queryByRole('textbox', { name: 'Code' });

describe('CW-P191 schema refresh on an open record', () => {
  it('keeps the open tab, the closed section and the draft when a new field arrives', async () => {
    const { user, refresh } = await open();
    await user.click(screen.getByRole('tab', { name: 'More' }));
    await user.click(screen.getByRole('button', { name: /Details/ }));
    await user.type(code()!, 'Draft');

    refresh([...BASE, field('phone', 'Data', 'Phone')], 'b');

    expect(await screen.findByRole('textbox', { name: 'Phone' })).toBeVisible();
    expect(screen.getByRole('tab', { name: 'More' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('button', { name: /Details/ })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(code()).toHaveValue('Draft');
  });

  it('drops the draft of a field the role can no longer read', async () => {
    const { user, refresh, saveRecord } = await open();
    await user.type(screen.getByRole('textbox', { name: /^Title/ }), ' edit');
    await user.click(screen.getByRole('tab', { name: 'More' }));
    await user.type(code()!, 'Secret');

    refresh(
      BASE.filter((f) => f.fieldname !== 'code'),
      'b',
    );
    await waitFor(() => expect(code()).not.toBeInTheDocument());
    expect(screen.getByRole('tab', { name: 'More' })).toHaveAttribute('aria-selected', 'true');

    // The right comes back: the field shows the stored value, not the old draft.
    refresh(BASE, 'c');
    expect(await screen.findByRole('textbox', { name: 'Code' })).toHaveValue('');
    expect(screen.getByText('1 unsaved change')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^Save/ }));
    await waitFor(() => expect(saveRecord).toHaveBeenCalledTimes(1));
    expect(saveRecord.mock.calls[0]?.[0].data).toEqual({ title: 'Stored edit' });
  });

  it('opens the first tab when the open tab is gone from the new definition', async () => {
    const { user, refresh } = await open();
    await user.click(screen.getByRole('tab', { name: 'More' }));

    refresh(BASE.slice(0, 2), 'b');

    expect(await screen.findByRole('textbox', { name: /^Title/ })).toBeVisible();
    expect(screen.queryByRole('tab', { name: 'More' })).not.toBeInTheDocument();
  });
});
