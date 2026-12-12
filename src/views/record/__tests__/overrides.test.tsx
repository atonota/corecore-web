import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { CatalogField } from '../catalog';
import {
  createRecordOverrideRegistry,
  overridesFromModules,
  RecordOverrideProvider,
  type RecordOverride,
} from '../overrides';
import type { DocField, DocTypeMeta, RecordDataAdapter } from '../types';

const META: DocTypeMeta = {
  schema: {
    name: 'Expense Claim',
    module: 'HRMS TR',
    sensitivity: 'standard',
    fields: [],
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

function stubAdapter(): RecordDataAdapter {
  return {
    getDocTypeMeta: vi.fn(),
    getRecord: vi.fn(),
    saveRecord: vi.fn(),
    searchLink: vi.fn(async () => []),
  };
}

function field(partial: Partial<DocField> = {}): DocField {
  return {
    fieldname: 'iban',
    fieldtype: 'Data',
    label: 'IBAN',
    read_only: false,
    component: 'input',
    sensitivity: 'standard',
    ...partial,
  };
}

const IBAN_OVERRIDE: RecordOverride = {
  doctype: 'Expense Claim',
  fields: {
    iban: ({ a11y, value, readOnly, onChange }) => (
      <input
        id={a11y.controlId}
        aria-labelledby={a11y.labelId}
        data-testid="iban-override"
        readOnly={readOnly}
        value={typeof value === 'string' ? value : ''}
        onChange={(e) => onChange(e.target.value.toUpperCase())}
      />
    ),
  },
};

function renderField(
  docField: DocField,
  doctype: string,
  overrides: readonly RecordOverride[],
  onChange = vi.fn(),
) {
  return render(
    <RecordOverrideProvider value={createRecordOverrideRegistry(overrides)}>
      <CatalogField
        field={docField}
        value="tr"
        doc={{ name: 'new-1' }}
        doctype={doctype}
        meta={META}
        adapter={stubAdapter()}
        locale="tr"
        onChange={onChange}
      />
    </RecordOverrideProvider>,
  );
}

describe('G-69 doctype başına özelleştirme kaydı', () => {
  it('kayıtlı alan için varsayılan bileşen yerine özel bileşeni çizer', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderField(field(), 'Expense Claim', [IBAN_OVERRIDE], onChange);

    const input = screen.getByTestId('iban-override');
    expect(screen.getByLabelText('IBAN')).toBe(input);
    expect(input).toHaveValue('tr');

    await user.type(input, 'x');
    expect(onChange).toHaveBeenLastCalledWith('iban', 'TRX');
  });

  it('başka doctype ya da başka alan için varsayılan bileşen kalır', () => {
    const { container, unmount } = renderField(field(), 'Leave Application', [IBAN_OVERRIDE]);
    expect(screen.queryByTestId('iban-override')).toBeNull();
    expect(container.querySelector('input.ant-input')).not.toBeNull();
    unmount();

    renderField(field({ fieldname: 'swift' }), 'Expense Claim', [IBAN_OVERRIDE]);
    expect(screen.queryByTestId('iban-override')).toBeNull();
  });

  it('özel bileşen salt okunur durumu alır', () => {
    renderField(field({ read_only: true }), 'Expense Claim', [IBAN_OVERRIDE]);
    expect(screen.getByTestId('iban-override')).toHaveAttribute('readonly');
  });

  it('desteklenmeyen alan tipini özel bileşenle açar', () => {
    renderField(field({ fieldtype: 'Custom IBAN', component: 'iban' }), 'Expense Claim', [
      IBAN_OVERRIDE,
    ]);
    expect(screen.getByTestId('iban-override')).toBeInTheDocument();
  });

  it('gizli alan için özel bileşen çizilmez', () => {
    renderField(field({ hidden: true }), 'Expense Claim', [IBAN_OVERRIDE]);
    expect(screen.queryByTestId('iban-override')).toBeNull();
  });

  it('aynı doctype iki kez kaydedilirse hata verir', () => {
    expect(() => createRecordOverrideRegistry([IBAN_OVERRIDE, IBAN_OVERRIDE])).toThrow(
      /Expense Claim/,
    );
  });

  it('kaydı olmayan alan için çizici vermez', () => {
    const registry = createRecordOverrideRegistry([{ doctype: 'Leave Application', fields: {} }]);
    expect(registry.fieldRenderer('Leave Application', 'iban')).toBeUndefined();
    expect(registry.fieldRenderer('Expense Claim', 'iban')).toBeUndefined();
  });

  it('overrides klasöründeki modüllerin varsayılan dışa aktarımını okur', () => {
    const overrides = overridesFromModules({
      './overrides/expense-claim.tsx': { default: IBAN_OVERRIDE },
    });
    expect(overrides).toEqual([IBAN_OVERRIDE]);
    expect(() => overridesFromModules({ './overrides/bos.tsx': {} })).toThrow(/bos\.tsx/);
  });
});

it('resolves each named section, action and list column only for its doctype', () => {
  const renderSlot = vi.fn(() => null);
  const registry = createRecordOverrideRegistry([
    {
      doctype: 'Expense Claim',
      sections: { details: renderSlot },
      actions: { details: renderSlot },
      columns: { details: renderSlot },
    },
  ]);
  for (const slot of ['sections', 'actions', 'columns'] as const) {
    expect(registry.renderer('Expense Claim', slot, 'details')).toBe(renderSlot);
    expect(registry.renderer('Expense Claim', slot, 'constructor')).toBeUndefined();
    expect(registry.renderer('Employee', slot, 'details')).toBeUndefined();
  }
});

it('uses registered renderers in the record section, button and collection cells', async () => {
  const { RecordView } = await import('../RecordView');
  const { TableView } = await import('../../collection/TableView');
  const { CardView } = await import('../../collection/CardView');
  const adapter = stubAdapter();
  vi.mocked(adapter.getDocTypeMeta).mockResolvedValue({
    ...META,
    schema: {
      ...META.schema,
      fields: [
        field({ fieldname: 'details', fieldtype: 'Section Break', component: 'section' }),
        field({ fieldname: 'approve', fieldtype: 'Button', component: 'button' }),
      ],
    },
  });
  const registry = createRecordOverrideRegistry([
    {
      doctype: META.schema.name,
      sections: { details: ({ children }) => <aside aria-label="Ayrıntılar">{children}</aside> },
      actions: {
        approve: ({ disabled }) => <button disabled={disabled}>İncele</button>,
      },
      columns: {
        name: ({ children }) => <span>Kayıt ({children})</span>,
        title: ({ children }) => <strong>Başlık ({children})</strong>,
      },
    },
  ]);
  const list = {
    definition: {
      doctype: META.schema.name,
      label: 'Liste',
      sensitivity: 'standard' as const,
      titleField: 'title',
      columns: [
        {
          sensitivity: 'standard' as const,
          fieldname: 'name',
          fieldtype: 'Data',
          label: 'Ad',
          component: 'input',
          choices: [],
          filterable: false,
        },
        {
          sensitivity: 'standard' as const,
          fieldname: 'title',
          fieldtype: 'Data',
          label: 'Başlık',
          component: 'input',
          choices: [],
          filterable: false,
        },
      ],
    },
    rows: [{ name: 'K1', title: 'Örnek' }],
    selected: [],
    selecting: false,
    onSelect: vi.fn(),
  };
  render(
    <RecordOverrideProvider value={registry}>
      <RecordView doctype={META.schema.name} adapter={adapter} createMode />
      <TableView {...list} />
      <CardView {...list} />
      <MemoryRouter>
        <TableView {...list} recordHref={(name) => '/record/' + name} />
        <CardView {...list} recordHref={(name) => '/record/' + name} />
      </MemoryRouter>
    </RecordOverrideProvider>,
  );
  const button = await screen.findByRole('button', { name: 'İncele' });
  expect(screen.getByRole('complementary', { name: 'Ayrıntılar' })).toContainElement(button);
  expect(button).toBeDisabled();
  const links = screen.getAllByRole('link', { name: 'Kayıt (K1)' });
  expect(links).toHaveLength(2);
  for (const link of links) expect(link).toHaveAttribute('href', '/record/K1');
  expect(screen.getAllByText('Kayıt (K1)')).toHaveLength(4);
  expect(screen.getAllByText('Başlık (Örnek)')).toHaveLength(4);
});

async function renderActionOverride(createMode: boolean) {
  const { RecordView } = await import('../RecordView');
  const record = { name: 'K1', modified: '2026-12-12 10:00:00' };
  const runDocAction = vi.fn(async () => undefined);
  const adapter = { ...stubAdapter(), runDocAction };
  vi.mocked(adapter.getDocTypeMeta).mockResolvedValue({
    ...META,
    schema: {
      ...META.schema,
      fields: [field({ fieldname: 'approve', fieldtype: 'Button', component: 'button' })],
    },
  });
  vi.mocked(adapter.getRecord).mockResolvedValue(record);
  const registry = createRecordOverrideRegistry([
    {
      doctype: META.schema.name,
      actions: {
        approve: ({ disabled, run }) => (
          <button aria-disabled={disabled} onClick={run}>
            Onayla
          </button>
        ),
      },
    },
  ]);
  render(
    <RecordOverrideProvider value={registry}>
      <RecordView
        doctype={META.schema.name}
        name={createMode ? undefined : record.name}
        createMode={createMode}
        adapter={adapter}
      />
    </RecordOverrideProvider>,
  );
  return { button: await screen.findByRole('button', { name: 'Onayla' }), runDocAction };
}

it('reports a new record action as unavailable and ignores run', async () => {
  const { button, runDocAction } = await renderActionOverride(true);
  expect(button).toHaveAttribute('aria-disabled', 'true');
  await userEvent.click(button);
  expect(runDocAction).not.toHaveBeenCalled();
});

it('enables the saved record action and calls the adapter once', async () => {
  const { button, runDocAction } = await renderActionOverride(false);
  expect(button).toHaveAttribute('aria-disabled', 'false');
  await userEvent.click(button);
  expect(runDocAction).toHaveBeenCalledOnce();
  expect(runDocAction).toHaveBeenCalledWith({
    doctype: META.schema.name,
    name: 'K1',
    action: 'approve',
    modified: '2026-12-12 10:00:00',
  });
});
