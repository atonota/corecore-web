/** Unclear number text in a field that the user hid or locked: the form is not saved and the text stays. */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { LanguageProvider } from '@/app/locale';
import { countryRules } from '@/app/locale/country-formats';

import { RecordView } from '../RecordView';
import { RecordApiError } from '../adapter';
import type { DocField, DocTypeMeta, FieldCondition, RecordDataAdapter } from '../types';

const field = (fieldname: string, fieldtype: string, over: Partial<DocField> = {}): DocField => ({
  fieldname,
  fieldtype,
  label: fieldname,
  read_only: false,
  component: fieldtype.toLowerCase(),
  sensitivity: 'standard',
  ...over,
});
const when = (name: string, scope: FieldCondition['scope'] = 'doc'): FieldCondition => ({
  field: name,
  op: 'truthy',
  scope,
});
const table = (fieldname: string, over: Partial<DocField> = {}) =>
  field(fieldname, 'Table', { options: 'Row', ...over });
const schema = {
  name: 'Bill',
  module: 'Demo',
  sensitivity: 'standard' as const,
  title_field: null,
  search_fields: null,
  sort_field: null,
};
const META = {
  schema: {
    ...schema,
    fields: [
      field('Show', 'Check'),
      field('Lock', 'Check'),
      field('Amount', 'Currency', {
        depends_on: when('Show'),
        read_only_depends_on: when('Lock'),
      }),
      table('Items', { read_only_depends_on: when('Lock') }),
      table('Extras', { depends_on: when('Show') }),
      field('Part', 'Section Break', { depends_on: when('Show') }),
      field('Fee', 'Currency'),
      field('Once', 'Currency', { set_only_once: true }),
    ],
  },
  child_tables: {
    Row: {
      ...schema,
      name: 'Row',
      fields: [field('Cost', 'Currency', { depends_on: when('Show', 'parent') })],
    },
  },
  catalog_version: 2,
  meta_hash: 'aaaa',
  perm_version: 'bbbb',
  mobile_cache_allowed: false,
} as unknown as DocTypeMeta;
const STORED = {
  name: 'K-1',
  modified: '2026-12-27 10:00:00.000000',
  docstatus: 0 as const,
  Show: 1,
  Lock: 0,
  Amount: 5,
  Fee: 6,
  Items: [
    { name: 'r1', Cost: 7 },
    { name: 'r2', Cost: 8 },
  ],
  Extras: [{ name: 'e1', Cost: 9 }],
};

async function open({
  locale = 'en',
  create = false,
  over = {},
}: {
  locale?: 'en' | 'tr';
  create?: boolean;
  over?: Record<string, unknown>;
} = {}) {
  const saveRecord = vi.fn((params: { data: Record<string, unknown> }) =>
    Promise.resolve({ ...STORED, ...over, ...params.data }),
  );
  const adapter = {
    getDocTypeMeta: () => Promise.resolve(META),
    getRecord: () => Promise.resolve({ ...STORED, ...over }),
    saveRecord,
    searchLink: vi.fn(),
  } as unknown as RecordDataAdapter;
  render(
    <LanguageProvider
      initialLanguage={locale}
      initialFormatting={{ country: countryRules({ number_format: '#,###.##' }) }}
    >
      <RecordView
        doctype="Bill"
        {...(create ? { createMode: true } : { name: 'K-1' })}
        locale={locale}
        adapter={adapter}
      />
    </LanguageProvider>,
  );
  await screen.findByRole('checkbox', { name: /Show/ });
  return { saveRecord, user: userEvent.setup() };
}
const box = (name: RegExp) => screen.getByRole('checkbox', { name });
const inputs = (name: RegExp) => screen.queryAllByRole<HTMLInputElement>('spinbutton', { name });
const save = () => screen.getByRole('button', { name: /^(Save|Kaydet)/ });

// [case, field, position in the form, switch, words of the message]
const CASES = [
  ['gizlenen üst alan', /Amount/, 0, /Show/, 'Amount is hidden'],
  ['kilitlenen üst alan', /Amount/, 0, /Lock/, 'Amount is locked'],
  ['bölümüyle gizlenen alan', /Fee/, 0, /Show/, 'Fee is hidden'],
  ['gizlenen alt tablo hücresi', /Cost/, 1, /Show/, 'Items, row 2, Cost is hidden'],
  ['tamamı gizlenen alt tablo', /Cost/, 2, /Show/, 'Extras, row 1, Cost is hidden'],
  ['kilitlenen alt tablo', /Cost/, 1, /Lock/, 'Items, row 2, Cost is locked'],
] as const;

describe('gizlenen ya da kilitlenen alandaki anlaşılmayan metin', () => {
  it.each(CASES)(
    '%s: kayıt durur, metin ve yeri söylenir',
    async (_case, name, at, toggle, words) => {
      const { saveRecord, user } = await open();
      const input = inputs(name)[at]!;
      await user.clear(input);
      await user.type(input, '1,2345');
      await user.click(box(toggle));
      await user.click(save());
      expect(saveRecord).not.toHaveBeenCalled();
      const alert = screen.getByRole('alert');
      expect(alert).toHaveTextContent(`${words}, but it still contains the text “1,2345”.`);
      expect(alert).toHaveTextContent('Discard');
      expect(alert).toHaveFocus();

      // The way out: the field comes back with the same text, and the message goes away.
      await user.click(box(toggle));
      expect(screen.queryByRole('alert')).toBeNull();
      const again = inputs(name)[at]!;
      expect(again).toHaveValue('1,2345');
      await user.clear(again);
      await user.type(again, '12');
      await user.click(save());
      await waitFor(() => expect(saveRecord).toHaveBeenCalledTimes(1));
      expect(JSON.stringify(saveRecord.mock.calls[0]?.[0].data)).toContain('12');
    },
  );

  it('kilitlenen alan tek değişiklik olsa da form değişmiş sayılır', async () => {
    const { user } = await open({ over: { Lock: 1 } });
    await user.click(box(/Lock/));
    const [amount] = inputs(/Amount/);
    await user.clear(amount!);
    await user.type(amount!, '1,2345');
    await user.click(box(/Lock/));
    expect(screen.getByText('1 unsaved change')).toBeInTheDocument();
    await user.click(save());
    expect(screen.getByRole('alert')).toHaveTextContent('Amount is locked');
    await user.click(screen.getByRole('button', { name: 'Discard' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(inputs(/Amount/)[0]).toHaveValue('5.00');
  });

  it('yeni kayıtta da istek gitmez', async () => {
    const { saveRecord, user } = await open({ create: true });
    await user.click(box(/Show/));
    await user.type(inputs(/Amount/)[0]!, '1,2345');
    await user.click(box(/Show/));
    await user.click(save());
    expect(saveRecord).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Amount is hidden');
    await user.click(box(/Show/));
    expect(inputs(/Amount/)[0]).toHaveValue('1,2345');
  });

  it('görünen hata da varsa odak o alana gider, ileti yine çıkar', async () => {
    const { saveRecord, user } = await open();
    for (const name of [/Amount/, /Fee/]) {
      const input = inputs(name)[0]!;
      await user.clear(input);
      await user.type(input, '1,2345');
    }
    await user.click(box(/Lock/));
    await user.click(save());
    expect(screen.getByRole('alert')).toHaveTextContent('Amount is locked');
    expect(screen.getByRole('alert')).not.toHaveTextContent('Fee');
    expect(inputs(/Fee/)[0]).toHaveFocus();
    expect(saveRecord).not.toHaveBeenCalled();
  });

  it('sunucudaki yeni değer alanı kilitlerse de kayıt durur', async () => {
    const server: Record<string, unknown> = {};
    const { saveRecord, user } = await open({ over: server });
    await user.clear(inputs(/Fee/)[0]!);
    await user.type(inputs(/Fee/)[0]!, '12');
    saveRecord.mockRejectedValueOnce(new RecordApiError({ code: 'conflict', message: 'Changed' }));
    server['Once'] = 3;
    await user.click(save());
    const keep = await screen.findByRole('button', { name: 'Keep my draft' });
    await user.type(inputs(/Once/)[0]!, '1,2345');
    await user.click(keep);
    expect(inputs(/Once/)[0]).toHaveAttribute('readonly');
    await user.click(save());
    expect(saveRecord).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('alert')).toHaveTextContent('Once is locked');
    // The user cannot unlock this field, so the message must not ask only for that.
    expect(screen.getByRole('alert')).toHaveTextContent(
      'If you can show or unlock the field, correct the text. If you cannot, “Discard” undoes all changes.',
    );
  });

  it.each(['kayıt', 'sunucu sürümü'] as const)(
    'önceki durdurma %s sonrasında unutulur: ileti Kaydet beklenmeden çıkmaz',
    async (way) => {
      const { saveRecord, user } = await open();
      const hideWrongAmount = async () => {
        const amount = inputs(/Amount/)[0]!;
        await user.clear(amount);
        await user.type(amount, '1,2345');
        await user.click(box(/Show/));
      };
      await hideWrongAmount();
      await user.click(save());
      expect(screen.getByRole('alert')).toBeInTheDocument();
      await user.click(box(/Show/));
      await user.clear(inputs(/Amount/)[0]!);
      await user.type(inputs(/Amount/)[0]!, '12');
      if (way === 'sunucu sürümü')
        saveRecord.mockRejectedValueOnce(
          new RecordApiError({ code: 'conflict', message: 'Changed' }),
        );
      await user.click(save());
      if (way === 'kayıt') await screen.findByText('Up to date');
      else await user.click(await screen.findByRole('button', { name: /server version/i }));
      await hideWrongAmount();
      expect(screen.queryByRole('alert')).toBeNull();
      await user.click(save());
      expect(screen.getByRole('alert')).toHaveTextContent('Amount is hidden');
    },
  );

  it('ileti Türkçedir', async () => {
    const { user } = await open({ locale: 'tr' });
    const cost = inputs(/Cost/)[1]!;
    await user.clear(cost);
    await user.type(cost, '1,2345');
    await user.click(box(/Show/));
    await user.click(save());
    const alert = within(screen.getByRole('alert'));
    expect(
      alert.getByText('Items, 2. satır, Cost alanı gizli, ama içinde “1,2345” yazısı duruyor.'),
    ).toBeInTheDocument();
    expect(alert.getByText(/“Vazgeç”/)).toBeInTheDocument();
  });
});

it('omits hidden cells but keeps the row identity when a section closes', async () => {
  const { user, saveRecord } = await open();
  for (const name of [/Fee/, /Cost/]) {
    const input = inputs(name)[0]!;
    await user.clear(input);
    await user.type(input, '12');
  }
  await user.click(box(/Show/));
  await user.click(save());
  await waitFor(() => expect(saveRecord).toHaveBeenCalledOnce());
  const data = saveRecord.mock.calls[0]?.[0].data;
  expect(data).not.toHaveProperty('Fee');
  expect(data?.['Items']).toEqual([{ name: 'r1' }, { name: 'r2' }]);
});
