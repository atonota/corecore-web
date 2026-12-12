import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
  type RenderOptions,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { validateDocTypeMeta } from '../schema';
import { RecordView } from '../RecordView';
import { createRecordOverrideRegistry, RecordOverrideProvider } from '../overrides';
import { LEAVE_META } from '../harness/leaveFixture';
import { CHECKBOX_META } from '../harness/checkboxFixture';
import type { DocTypeMeta, RecordDataAdapter } from '../types';

function renderForm(meta: DocTypeMeta = LEAVE_META) {
  const adapter: RecordDataAdapter = {
    getDocTypeMeta: vi.fn(async () => meta),
    getRecord: vi.fn(async () => ({ name: 'SAMPLE-LEAVE-1' })),
    saveRecord: vi.fn(async () => ({ name: 'SAMPLE-LEAVE-1' })),
    searchLink: vi.fn(async () => []),
  };
  const view = render(<RecordView doctype={meta.schema.name} createMode adapter={adapter} />);
  return { ...view, adapter };
}

describe('record sections and field validation', () => {
  it('marks an unchecked required checkbox invalid and clears only its error when checked', async () => {
    const user = userEvent.setup();
    const { adapter } = renderForm(CHECKBOX_META);
    const checkbox = await screen.findByRole('checkbox', { name: 'Bilgileri kontrol ettim' });
    expect(checkbox).not.toHaveAttribute('aria-invalid');
    expect(checkbox).not.toBeChecked();

    await user.click(screen.getByRole('button', { name: 'Kaydet' }));
    expect(checkbox).toHaveAttribute('aria-invalid', 'true');
    const error = checkbox.closest('.rv-field')!.querySelector('.rv-field-error')!;
    expect(error).toBeVisible();
    expect(checkbox.getAttribute('aria-describedby')?.split(' ')).toContain(error.id);
    expect(adapter.saveRecord).not.toHaveBeenCalled();

    await user.click(checkbox);
    expect(checkbox).toBeChecked();
    expect(checkbox).not.toHaveAttribute('aria-invalid');
    expect(error).not.toBeInTheDocument();
    expect(checkbox).toHaveAccessibleDescription('Göndermeden önce bilgileri kontrol edin.');
    expect(screen.getByRole('textbox', { name: /Başlık/ })).toHaveAttribute('aria-invalid', 'true');
  });

  it('focuses the first invalid checkbox, then the next invalid field after correction', async () => {
    const user = userEvent.setup();
    const { adapter } = renderForm(CHECKBOX_META);
    const checkbox = await screen.findByRole('checkbox', { name: 'Bilgileri kontrol ettim' });
    const save = screen.getByRole('button', { name: 'Kaydet' });
    await user.click(save);
    expect(checkbox).toHaveFocus();
    await user.click(save);
    expect(checkbox).toHaveFocus();

    await user.keyboard(' ');
    expect(checkbox).toBeChecked();
    await user.click(save);
    expect(screen.getByRole('textbox', { name: /Başlık/ })).toHaveFocus();
    expect(adapter.saveRecord).not.toHaveBeenCalled();
  });

  it('does not submit a read-only form through native form submission', async () => {
    const meta: DocTypeMeta = {
      ...LEAVE_META,
      schema: {
        ...LEAVE_META.schema,
        fields: LEAVE_META.schema.fields.filter((field) => field.read_only),
      },
    };
    const { container, adapter } = renderForm(meta);
    await screen.findByLabelText('Ad');
    fireEvent.submit(container.querySelector('form')!);
    expect(adapter.saveRecord).not.toHaveBeenCalled();
  });

  it('names each section with its visible heading', async () => {
    renderForm();
    for (const name of ['Kişi bilgisi', 'İzin bilgisi']) {
      const section = await screen.findByRole('region', { name });
      const heading = within(section).getByRole('heading', { level: 2, name });
      expect(heading).toBeVisible();
      expect(heading.id).not.toBe('');
      expect(section).toHaveAttribute('aria-labelledby', heading.id);
    }
  });

  it.each([undefined, '', '   '])(
    'renders an unnamed section without an empty heading (%s)',
    async (label) => {
      const meta: DocTypeMeta = {
        ...LEAVE_META,
        schema: {
          ...LEAVE_META.schema,
          fields: LEAVE_META.schema.fields.map((field) =>
            field.fieldtype === 'Section Break' ? { ...field, label } : field,
          ),
        },
      };
      const { container } = renderForm(meta);
      await screen.findByRole('combobox', { name: /İzin türü/ });
      expect(container.querySelectorAll('.rv-section-card')).toHaveLength(2);
      expect(screen.queryByRole('heading', { level: 2 })).not.toBeInTheDocument();
      expect(container.querySelector('.rv-section-card[aria-labelledby]')).toBeNull();
    },
  );

  it('places each error immediately below its control and retains the help association', async () => {
    const user = userEvent.setup();
    const { adapter } = renderForm();
    await user.click(await screen.findByRole('button', { name: 'Kaydet' }));
    const section = screen.getByRole('region', { name: 'İzin bilgisi' });
    for (const name of ['İzin türü', 'Başlangıç tarihi', 'Bitiş tarihi']) {
      const control = within(section).getByLabelText(new RegExp(name), { selector: 'input' });
      expect(control).toHaveAttribute('aria-invalid', 'true');
      const field = control.closest('.rv-field')!;
      const error = field.querySelector<HTMLElement>('.rv-field-error')!;
      expect(error).toBeVisible();
      expect(control.getAttribute('aria-describedby')?.split(' ')).toContain(error.id);
      expect(field).toContainElement(error);
      expect(error.previousElementSibling?.contains(control)).toBe(true);
    }
    const date = within(section).getByLabelText(/Başlangıç tarihi/);
    expect(date.getAttribute('aria-describedby')?.split(' ')).toHaveLength(2);
    expect(adapter.saveRecord).not.toHaveBeenCalled();
  });

  it('announces the count on every rejected submit and clears only a corrected field', async () => {
    const user = userEvent.setup();
    renderForm();
    const save = await screen.findByRole('button', { name: 'Kaydet' });
    await user.click(save);
    const live = screen.getByRole('status');
    expect(live).toHaveAttribute('aria-live', 'polite');
    expect(live).toHaveAttribute('aria-atomic', 'true');
    expect(live).toHaveTextContent('3 alanda hata var.');
    expect(screen.getByRole('combobox', { name: /İzin türü/ })).toHaveFocus();
    const firstAnnouncement = live.firstElementChild;
    await user.click(save);
    expect(live.firstElementChild).not.toBe(firstAnnouncement);
    const start = screen.getByLabelText(/Başlangıç tarihi/);
    await userEvent.click(start);
    fireEvent.change(start, { target: { value: '2026-11-27' } });
    await userEvent.keyboard('{Enter}');
    expect(start).not.toHaveAttribute('aria-invalid', 'true');
    expect(start.closest('.rv-field')?.querySelector('.rv-field-error')).toBeNull();
    expect(screen.getByLabelText(/Bitiş tarihi/)).toHaveAttribute('aria-invalid', 'true');
    await user.click(save);
    expect(live).toHaveTextContent('2 alanda hata var.');
  });

  it('opens the first invalid field’s tab and collapsed section before focusing it', async () => {
    const user = userEvent.setup();
    const meta: DocTypeMeta = {
      ...LEAVE_META,
      schema: {
        ...LEAVE_META.schema,
        fields: [
          {
            fieldname: 'leave_tab',
            fieldtype: 'Tab Break',
            label: 'Talep',
            read_only: false,
            component: 'tab',
            sensitivity: 'standard',
          },
          ...LEAVE_META.schema.fields.map((field) =>
            field.fieldname === 'leave_section' ? { ...field, collapsible: true } : field,
          ),
          {
            fieldname: 'other_tab',
            fieldtype: 'Tab Break',
            label: 'Diğer',
            read_only: false,
            component: 'tab',
            sensitivity: 'standard',
          },
          {
            fieldname: 'note',
            fieldtype: 'Data',
            label: 'Not',
            read_only: false,
            component: 'input',
            sensitivity: 'standard',
          },
        ],
      },
    };
    renderForm(meta);
    await user.click(await screen.findByRole('button', { name: /İzin bilgisi/ }));
    await user.click(screen.getByRole('tab', { name: 'Diğer' }));
    await user.click(screen.getByRole('button', { name: 'Kaydet' }));
    await waitFor(() => expect(screen.getByRole('combobox', { name: /İzin türü/ })).toHaveFocus());
    expect(screen.getByRole('tab', { name: 'Talep' })).toHaveAttribute('aria-selected', 'true');
  });
});

function projectMeta(required: boolean) {
  const common = { read_only: false, sensitivity: 'standard' } as const;
  const fields = [
    {
      ...common,
      fieldname: 'project',
      label: 'Proje',
      fieldtype: 'Link',
      component: 'link-select',
      options: 'Project',
      link_filters: JSON.stringify({ disabled: 0, note: 'doc.note' }),
    },
    {
      ...common,
      fieldname: 'title',
      label: 'Başlık',
      fieldtype: 'Data',
      component: 'input',
      fetch_from: 'project.title',
      reqd: required,
    },
    {
      ...common,
      fieldname: 'note',
      label: 'Not',
      fieldtype: 'Data',
      component: 'input',
      fetch_from: 'project.note',
      fetch_if_empty: true,
    },
    {
      ...common,
      fieldname: 'code',
      label: 'Kod',
      fieldtype: 'Data',
      component: 'input',
      fetch_from: 'project.code',
      reqd: required,
    },
  ];
  return validateDocTypeMeta({
    ...LEAVE_META,
    schema: { ...LEAVE_META.schema, name: 'Task', fields },
  });
}

it('loads required destinations of default links before saving', async () => {
  const meta = projectMeta(true);
  const fields = meta.schema.fields.map((field) =>
    field.fieldname === 'project' ? { ...field, default: 'P1' } : field,
  );
  const { adapter } = renderForm({ ...meta, schema: { ...meta.schema, fields } });
  vi.mocked(adapter.getRecord).mockResolvedValue({ name: 'P1', title: 'Başlangıç', code: 'A' });
  await screen.findByDisplayValue('Başlangıç');
  await userEvent.click(screen.getByRole('button', { name: 'Kaydet' }));
  expect(adapter.saveRecord).toHaveBeenCalled();
});

it('revalidates fetched fields and preserves populated fetch_if_empty destinations', async () => {
  const { adapter } = renderForm(projectMeta(true));
  vi.mocked(adapter.getRecord).mockResolvedValue({
    name: 'P1',
    title: 'Proje başlığı',
    note: 'Kaynak not',
  });
  vi.mocked(adapter.searchLink).mockResolvedValue([{ value: 'P1', label: 'Örnek proje' }]);
  await userEvent.type(await screen.findByLabelText('Not'), 'Yerel not');
  await userEvent.click(screen.getByRole('button', { name: 'Kaydet' }));
  expect(screen.getByRole('textbox', { name: /Başlık/ })).toHaveAttribute('aria-invalid', 'true');
  await userEvent.click(screen.getByRole('combobox', { name: 'Proje' }));
  await userEvent.click(await screen.findByText('Örnek proje'));
  await waitFor(() =>
    expect(screen.getByRole('textbox', { name: /Başlık/ })).toHaveValue('Proje başlığı'),
  );
  expect(screen.getByRole('textbox', { name: /Başlık/ })).not.toHaveAttribute(
    'aria-invalid',
    'true',
  );
  expect(adapter.searchLink).toHaveBeenCalledWith(
    expect.objectContaining({ filters: { disabled: 0, note: 'Yerel not' } }),
  );
  expect(screen.getByLabelText('Not')).toHaveValue('Yerel not');
  expect(screen.getByRole('textbox', { name: /Kod/ })).toHaveAttribute('aria-invalid', 'true');
});

it.each(['offline', 'wrong record'])(
  'blocks an unresolved optional replacement after %s',
  async (failure) => {
    const meta = projectMeta(false);
    const adapter: RecordDataAdapter = {
      getDocTypeMeta: vi.fn(async () => meta),
      getRecord: vi.fn(async () => ({ name: 'T1', project: 'P1', title: 'Proje başlığı' })),
      searchLink: vi.fn(async () => [{ value: 'P2', label: 'İkinci proje' }]),
      saveRecord: vi.fn(async () => ({ name: 'T1' })),
    };
    render(<RecordView doctype="Task" name="T1" adapter={adapter} />);
    await screen.findByRole('combobox', { name: 'Proje' });
    if (failure === 'offline')
      vi.mocked(adapter.getRecord).mockRejectedValueOnce(new Error('offline'));
    else vi.mocked(adapter.getRecord).mockResolvedValueOnce({ name: 'P3', title: 'Yanlış kayıt' });
    await userEvent.click(screen.getByRole('combobox', { name: 'Proje' }));
    await userEvent.click(await screen.findByText('İkinci proje'));
    await waitFor(() => expect(adapter.getRecord).toHaveBeenCalledTimes(2));
    expect(screen.getByRole('textbox', { name: /Başlık/ })).toHaveValue('Proje başlığı');
    const save = screen.getByRole('button', { name: 'Kaydet' });
    expect(save).toBeDisabled();
    fireEvent.submit(save.closest('form')!);
    expect(adapter.saveRecord).not.toHaveBeenCalled();
    const project = screen.getByRole('combobox', { name: 'Proje' });
    await userEvent.click(project.closest('.ant-select')!.querySelector('.ant-select-clear')!);
    expect(screen.getByRole('textbox', { name: /Başlık/ })).toHaveValue('');
    expect(save).toBeEnabled();
    await userEvent.click(save);
    expect(adapter.saveRecord).toHaveBeenCalledWith(
      expect.objectContaining({ data: { project: null, title: null } }),
    );
  },
);

it('clears the Dynamic Link and fetched value when its target changes during a replacement', async () => {
  const common = { read_only: false, sensitivity: 'standard' } as const;
  const fields = [
    {
      ...common,
      fieldname: 'kind',
      label: 'Tür',
      fieldtype: 'Select',
      component: 'select',
      choices: [
        { value: 'Customer', label: 'Customer' },
        { value: 'Supplier', label: 'Supplier' },
      ],
    },
    {
      ...common,
      fieldname: 'party',
      label: 'Kayıt',
      fieldtype: 'Dynamic Link',
      component: 'dynamic-link',
      options: 'kind',
      link_filters: [['Customer', 'kind', '=', 'eval:doc.kind']],
    },
    {
      ...common,
      fieldname: 'title',
      label: 'Başlık',
      fieldtype: 'Data',
      component: 'input',
      fetch_from: 'party.title',
    },
  ];
  const { adapter } = renderForm({ ...LEAVE_META, schema: { ...LEAVE_META.schema, fields } });
  await userEvent.click(await screen.findByRole('combobox', { name: 'Tür' }));
  await userEvent.click(
    await screen.findByText('Customer', { selector: '.ant-select-item-option-content' }),
  );
  vi.mocked(adapter.searchLink).mockResolvedValue([{ value: 'C1' }, { value: 'C2' }]);
  vi.mocked(adapter.getRecord).mockResolvedValueOnce({ name: 'C1', title: 'İlk kayıt' });
  await userEvent.click(screen.getByRole('combobox', { name: 'Kayıt' }));
  await userEvent.click(await screen.findByText('C1', { selector: '.rv-link-option span' }));
  expect(screen.getByLabelText('Başlık')).toHaveValue('İlk kayıt');
  expect(adapter.searchLink).toHaveBeenCalledWith(
    expect.objectContaining({
      doctype: 'Customer',
      filters: [['Customer', 'kind', '=', 'Customer']],
    }),
  );
  let finish!: () => void;
  vi.mocked(adapter.getRecord).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = () => resolve({ name: 'C2', title: 'Geciken kayıt' });
      }),
  );
  await userEvent.click(screen.getByRole('combobox', { name: 'Kayıt' }));
  await userEvent.click(await screen.findByText('C2', { selector: '.rv-link-option span' }));
  await userEvent.click(screen.getByRole('combobox', { name: 'Tür' }));
  await userEvent.click(
    await screen.findByText('Supplier', { selector: '.ant-select-item-option-content' }),
  );
  await act(async () => finish());
  expect(screen.getByLabelText('Başlık')).toHaveValue('');
  await userEvent.click(screen.getByRole('button', { name: 'Kaydet' }));
  expect(adapter.saveRecord).toHaveBeenCalledWith(
    expect.objectContaining({
      data: expect.objectContaining({ kind: 'Supplier', party: null, title: null }),
    }),
  );
});

describe.each([false, true])('linked fields in a child row: %s', (child) => {
  const project = projectMeta(false);
  const [source, title, note] = project.schema.fields;
  const table = {
    ...source!,
    fieldname: 'lines',
    fieldtype: 'Table',
    component: 'table',
    options: 'Line',
  };
  function mount(
    fields: DocTypeMeta['schema']['fields'],
    values: Record<string, unknown>,
    options?: RenderOptions,
  ) {
    const row = { ...values, name: 'R1' };
    const meta = {
      ...project,
      schema: { ...project.schema, fields: child ? [table] : fields },
      child_tables: { Line: { ...project.schema, name: 'Line', fields } },
    };
    const adapter: RecordDataAdapter = {
      getDocTypeMeta: vi.fn(async () => meta),
      getRecord: vi.fn(async () => ({ ...(child ? { lines: [row] } : values), name: 'T1' })),
      searchLink: vi.fn(async () => [{ value: 'P2', label: 'İkinci proje' }]),
      saveRecord: vi.fn(async () => ({ name: 'T1' })),
    };
    const view = render(<RecordView doctype="Task" name="T1" adapter={adapter} />, options);
    return Object.assign(adapter, {
      replace(next: RecordDataAdapter) {
        view.rerender(<RecordView doctype="Task" name="T1" adapter={next} />);
      },
    });
  }
  async function selectProject() {
    await userEvent.click((await screen.findAllByRole('combobox'))[0]!);
    await userEvent.click(await screen.findByText('İkinci proje'));
  }
  it('searches, fetches and saves a Dynamic Link with a padded controller', async () => {
    const adapter = mount(
      [
        { ...source!, fieldtype: 'Dynamic Link', options: 'kind', component: 'dynamic-link' },
        title!,
        { ...note!, fieldname: 'kind', fetch_from: null },
      ],
      { kind: ' Project ', title: 'Eski' },
    );
    await screen.findByDisplayValue('Eski');
    let finish!: () => void;
    vi.mocked(adapter.getRecord).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({ doctype: 'Project', name: 'P2', title: 'Yeni' });
        }),
    );
    await selectProject();
    expect(adapter.searchLink).toHaveBeenCalledWith(
      expect.objectContaining({ doctype: 'Project' }),
    );
    expect(adapter.getRecord).toHaveBeenCalledWith(
      expect.objectContaining({ doctype: 'Project', name: 'P2' }),
    );
    fireEvent.change(screen.getByDisplayValue('Project'), { target: { value: 'Project' } });
    expect(screen.getByRole('button', { name: 'Kaydet' })).toBeDisabled();
    await act(async () => finish());
    await screen.findByDisplayValue('Yeni');
    await userEvent.click(screen.getByRole('button', { name: 'Kaydet' }));
    const saved = expect.objectContaining({ project: 'P2', title: 'Yeni' });
    expect(adapter.saveRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        data: child ? expect.objectContaining({ lines: [saved] }) : saved,
      }),
    );
  });
  it.each(['C1', 'S1'])(
    'fetches the replacement dynamic pair with record name %s',
    async (party) => {
      const adapter = mount(
        [
          source!,
          { ...title!, fieldname: 'kind', fetch_from: 'project.kind' },
          {
            ...source!,
            fieldname: 'party',
            fieldtype: 'Dynamic Link',
            component: 'dynamic-link',
            options: 'kind',
            fetch_from: 'project.party',
          },
          { ...title!, fetch_from: 'party.title' },
        ],
        { project: 'P1', kind: 'Customer', party: 'C1', title: 'Eski' },
      );
      await screen.findByDisplayValue('Eski');
      vi.mocked(adapter.getRecord)
        .mockResolvedValueOnce({ name: 'P2', kind: 'Supplier', party })
        .mockResolvedValueOnce({ name: party, title: 'Yeni' });
      await selectProject();
      await screen.findByDisplayValue('Yeni');
      expect(adapter.getRecord).toHaveBeenLastCalledWith(
        expect.objectContaining({ doctype: 'Supplier', name: party }),
      );
    },
  );
  it.each([
    { kind: 'Customer', fetchTarget: true },
    { kind: null, fetchTarget: true },
    { kind: null, fetchTarget: false },
    { kind: ' ', fetchTarget: false },
  ])(
    'clears a fetched dynamic name without a target (from $kind, fetch target: $fetchTarget)',
    async ({ kind, fetchTarget }) => {
      const initial = { project: 'P1', kind, party: kind?.trim() ? 'C1' : null, title: 'Eski' };
      const adapter = mount(
        [
          source!,
          { ...title!, fieldname: 'kind', ...(fetchTarget && { fetch_from: 'project.kind' }) },
          {
            ...source!,
            fieldname: 'party',
            fieldtype: 'Dynamic Link',
            component: 'dynamic-link',
            options: 'kind',
            fetch_from: 'project.party',
          },
          { ...title!, fetch_from: 'party.title' },
        ],
        initial,
      );
      await screen.findByDisplayValue('Eski');
      vi.mocked(adapter.getRecord).mockResolvedValueOnce({ name: 'P2', party: 'S1' });
      await selectProject();
      await userEvent.click(screen.getByRole('button', { name: 'Kaydet' }));
      const values = { project: 'P2', kind: null, party: null, title: null };
      expect(adapter.saveRecord).toHaveBeenCalledTimes(1);
      const patch = vi.mocked(adapter.saveRecord).mock.calls[0]![0].data;
      if (child) expect(patch.lines).toEqual([expect.objectContaining(values)]);
      else expect({ ...initial, ...patch }).toMatchObject(values);
    },
  );
  it('follows fetched links and blocks submit until the last response', async () => {
    const adapter = mount(
      [
        { ...source!, fetch_from: 'customer.project' },
        { ...source!, fieldname: 'customer', options: 'Customer', fetch_from: 'project.customer' },
        { ...title!, fetch_from: 'customer.title' },
      ],
      { project: 'P1', customer: 'A', title: 'Eski' },
    );
    await screen.findByDisplayValue('Eski');
    let finish!: () => void;
    vi.mocked(adapter.getRecord)
      .mockResolvedValueOnce({ name: 'P2', customer: 'B' })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = () => resolve({ name: 'B', title: 'Yeni', project: 'P3' });
          }),
      );
    await selectProject();
    await waitFor(() =>
      expect(adapter.getRecord).toHaveBeenCalledWith(
        expect.objectContaining({ doctype: 'Customer', name: 'B' }),
      ),
    );
    const save = screen.getByRole('button', { name: 'Kaydet' });
    expect(save).toBeDisabled();
    fireEvent.submit(save.closest('form')!);
    expect(adapter.saveRecord).not.toHaveBeenCalled();
    await act(async () => finish());
    await screen.findByDisplayValue('Yeni');
    expect(save).toBeEnabled();
    const projectSelect = screen.getAllByRole('combobox')[0]!.closest('.ant-select')!;
    await userEvent.click(projectSelect.querySelector('.ant-select-clear')!);
    expect(screen.getByRole('textbox')).toHaveValue('');
    expect(adapter.getRecord).toHaveBeenCalledTimes(3);
  });
  it('defers a party selected while its controller lookup is pending', async () => {
    const adapter = mount(
      [
        source!,
        { ...note!, fieldname: 'kind', fetch_from: 'project.kind', fetch_if_empty: false },
        {
          ...source!,
          fieldname: 'party',
          fieldtype: 'Dynamic Link',
          component: 'dynamic-link',
          options: 'kind',
        },
        { ...title!, fetch_from: 'party.title', fetch_if_empty: true },
      ],
      { kind: 'Customer' },
    );
    const combos = await screen.findAllByRole('combobox');
    let finishProject!: () => void;
    vi.mocked(adapter.getRecord)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finishProject = () => resolve({ name: 'P2', kind: 'Supplier' });
          }),
      )
      .mockResolvedValue({ name: 'C1', title: 'Stale' });
    await selectProject();
    vi.mocked(adapter.searchLink).mockResolvedValue([{ value: 'C1', label: 'Kayıt seçimi' }]);
    await userEvent.click(combos[1]!);
    await userEvent.click(await screen.findByText('Kayıt seçimi'));
    expect(adapter.getRecord).toHaveBeenCalledTimes(2);
    await act(async () => finishProject());
    expect(screen.queryByDisplayValue('Stale')).toBeNull();
    expect(screen.getByRole('button', { name: 'Kaydet' })).toBeEnabled();
  });
  it.each(['Customer', 'Supplier'])(
    'waits for the replacement dynamic controller %s',
    async (kind) => {
      const adapter = mount(
        [
          source!,
          { ...note!, fieldname: 'kind', fetch_from: 'project.kind', fetch_if_empty: false },
          {
            ...source!,
            fieldname: 'party',
            fieldtype: 'Dynamic Link',
            component: 'dynamic-link',
            options: 'kind',
          },
          { ...title!, fetch_from: 'party.title', fetch_if_empty: true },
        ],
        { kind: 'Customer' },
      );
      const combos = await screen.findAllByRole('combobox');
      let finishOld!: () => void;
      let finishProject!: () => void;
      vi.mocked(adapter.getRecord)
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              finishOld = () => resolve({ name: 'P2', title: 'Stale' });
            }),
        )
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              finishProject = () => resolve({ name: 'P2', kind });
            }),
        )
        .mockResolvedValueOnce({ name: 'P2', title: 'Effective' });
      await userEvent.click(combos[1]!);
      await userEvent.click(await screen.findByText('İkinci proje'));
      vi.mocked(adapter.searchLink).mockResolvedValue([{ value: 'P2', label: 'Proje seçimi' }]);
      await userEvent.click(combos[0]!);
      await userEvent.click(await screen.findByText('Proje seçimi'));
      await act(async () => finishOld());
      expect(screen.queryByDisplayValue('Stale')).toBeNull();
      await act(async () => finishProject());
      await userEvent.click(screen.getByRole('button', { name: 'Kaydet' }));
      expect(vi.mocked(adapter.saveRecord).mock.calls).toHaveLength(1);
      const patch = vi.mocked(adapter.saveRecord).mock.calls[0]![0].data;
      const result = child ? (patch.lines as Record<string, unknown>[])[0]! : patch;
      expect(result.title ?? null).toBe(kind === 'Customer' ? 'Effective' : null);
      expect(result.kind ?? 'Customer').toBe(kind);
    },
  );
  it.each([
    ['A', ''],
    ['B', ''],
    ['B', 'Yerel'],
  ])(
    'resumes the effective customer %s after replacing a project with local title "%s"',
    async (customer, localTitle) => {
      const adapter = mount(
        [
          source!,
          {
            ...source!,
            fieldname: 'customer',
            options: 'Customer',
            fetch_from: 'project.customer',
          },
          { ...title!, fetch_from: 'customer.title', fetch_if_empty: true },
        ],
        {},
      );
      await screen.findAllByRole('combobox');
      let finishOld!: () => void;
      let finishProject!: () => void;
      vi.mocked(adapter.getRecord)
        .mockResolvedValueOnce({ name: 'P2', customer: 'A' })
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              finishOld = () => resolve({ name: 'A', title: 'Stale' });
            }),
        )
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              finishProject = () => resolve({ name: 'P3', customer });
            }),
        )
        .mockResolvedValueOnce({ name: customer, title: 'Effective' });
      await selectProject();
      vi.mocked(adapter.searchLink).mockResolvedValue([{ value: 'P3', label: 'Üçüncü proje' }]);
      const combo = screen.getAllByRole('combobox')[0]!;
      await userEvent.click(combo);
      await userEvent.type(combo, 'P3');
      await userEvent.click(await screen.findByText('Üçüncü proje'));
      const save = screen.getByRole('button', { name: 'Kaydet' });
      const titleInput = screen.getByRole('textbox');
      if (localTitle) fireEvent.change(titleInput, { target: { value: localTitle } });
      await act(async () => finishOld());
      expect(save).toBeDisabled();
      fireEvent.submit(save.closest('form')!);
      expect(adapter.saveRecord).not.toHaveBeenCalled();
      expect(titleInput).toHaveValue(localTitle);
      await act(async () => finishProject());
      expect(titleInput).toHaveValue(localTitle || 'Effective');
      await userEvent.click(save);
      const saved = expect.objectContaining({
        project: 'P3',
        customer,
        title: localTitle || 'Effective',
      });
      expect(adapter.saveRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          data: child ? expect.objectContaining({ lines: [saved] }) : saved,
        }),
      );
    },
  );
  it.each([
    ['A', true, 'empty'],
    ['B', true, 'empty'],
    ['B', false, 'empty'],
    ['B', true, 'prefilled'],
    ['B', false, 'edited'],
  ] as const)(
    'initializes the effective customer %s with early default response %s and %s title',
    async (customer, early, titleState) => {
      const initialTitle = titleState === 'prefilled' ? 'Yerel' : '';
      const defaults = { project: 'P1', customer: 'A', title: initialTitle };
      const fields = [
        {
          ...source!,
          fieldname: 'customer',
          options: 'Customer',
          fetch_from: 'project.customer',
          default: 'A',
        },
        { ...source!, default: 'P1' },
        { ...title!, fetch_from: 'customer.title', fetch_if_empty: true, default: initialTitle },
      ];
      const { adapter } = renderForm({
        ...project,
        schema: {
          ...project.schema,
          fields: child ? [{ ...table, default: [defaults] as unknown as string }] : fields,
        },
        child_tables: { Line: { ...project.schema, name: 'Line', fields } },
      });
      let finish!: () => void;
      let releaseDefault!: () => void;
      const delayed = new Promise<void>((resolve) => {
        releaseDefault = resolve;
      });
      vi.mocked(adapter.getRecord).mockImplementation(async ({ name }) => {
        if (name === 'P1') {
          await new Promise<void>((resolve) => {
            finish = resolve;
          });
          return { name, customer };
        }
        if (name === 'A' && !early) await delayed;
        return { name, title: name + '-title' };
      });
      const save = await screen.findByRole('button', { name: 'Kaydet' });
      expect(save).toBeDisabled();
      expect(vi.mocked(adapter.getRecord).mock.calls.map(([request]) => request.name)).toEqual([
        'P1',
      ]);
      if (titleState === 'edited') {
        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Yerel' } });
      }
      await act(async () => finish());
      await act(async () => releaseDefault());
      await userEvent.click(save);
      const saved = expect.objectContaining({
        customer,
        title: titleState === 'empty' ? customer + '-title' : 'Yerel',
      });
      expect(adapter.saveRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          data: child ? expect.objectContaining({ lines: [saved] }) : saved,
        }),
      );
    },
  );
  it.each([
    ['Customer', 'project first'],
    ['Customer', 'party first'],
    ['Supplier', 'project first'],
    ['Supplier', 'party first'],
  ] as const)(
    'defers a default Dynamic Link read until its fetched controller %s resolves (%s)',
    async (kind, order) => {
      const defaults = { project: 'P1', kind: 'Customer', party: 'C1', title: '' };
      const fields = [
        { ...source!, default: 'P1' },
        {
          ...note!,
          fieldname: 'kind',
          fetch_from: 'project.kind',
          fetch_if_empty: false,
          default: 'Customer',
        },
        {
          ...source!,
          fieldname: 'party',
          fieldtype: 'Dynamic Link',
          component: 'dynamic-link',
          options: 'kind',
          default: 'C1',
        },
        { ...title!, fetch_from: 'party.title', fetch_if_empty: true },
      ];
      if (order === 'party first') fields.reverse();
      const { adapter } = renderForm({
        ...project,
        schema: {
          ...project.schema,
          fields: child ? [{ ...table, default: [defaults] as unknown as string }] : fields,
        },
        child_tables: { Line: { ...project.schema, name: 'Line', fields } },
      });
      let finishParty!: () => void;
      const party = new Promise<{ name: string; title: string }>((resolve) => {
        finishParty = () => resolve({ name: 'C1', title: 'Customer/C1' });
      });
      let finishProject!: () => void;
      const projectReply = new Promise<{ name: string; kind: string }>((resolve) => {
        finishProject = () => resolve({ name: 'P1', kind });
      });
      const reads: string[] = [];
      vi.mocked(adapter.getRecord).mockImplementation(({ doctype, name }) => {
        reads.push(doctype + '/' + name);
        return name === 'P1' ? projectReply : party;
      });
      const save = await screen.findByRole('button', { name: 'Kaydet' });
      expect(reads).toEqual(['Project/P1']);
      expect(save).toBeDisabled();
      if (order === 'party first') {
        await act(async () => finishParty());
        expect(save).toBeDisabled();
      }
      await act(async () => finishProject());
      if (kind === 'Customer') {
        expect(reads).toEqual(['Project/P1', 'Customer/C1']);
        if (order === 'project first') {
          expect(save).toBeDisabled();
          await act(async () => finishParty());
        }
      } else {
        expect(reads).toEqual(['Project/P1']);
      }
      await waitFor(() => expect(save).toBeEnabled());
      await userEvent.click(save);
      const saved = expect.objectContaining(
        kind === 'Customer'
          ? { kind, party: 'C1', title: 'Customer/C1' }
          : { kind, party: null, title: null },
      );
      expect(adapter.saveRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          data: child ? expect.objectContaining({ lines: [saved] }) : saved,
        }),
      );
    },
  );
  if (child) {
    it.each(['Table', 'Table MultiSelect'])(
      'fetches an empty fetch_if_empty %s from its default link',
      async (fieldtype) => {
        const fields = [source!, title!];
        const { adapter } = renderForm({
          ...project,
          schema: {
            ...project.schema,
            fields: [
              { ...source!, default: 'P1' },
              {
                ...table,
                fieldtype,
                component: fieldtype === 'Table' ? 'table' : 'table-multiselect',
                fetch_from: 'project.lines',
                fetch_if_empty: true,
              },
            ],
          },
          child_tables: { Line: { ...project.schema, name: 'Line', fields } },
        });
        vi.mocked(adapter.getRecord).mockImplementation(async ({ name }) =>
          name === 'P1'
            ? { name, lines: [{ name: 'Line-1', project: 'P2', title: 'Kaynak' }] }
            : { name, title: 'Kaynak' },
        );
        const save = await screen.findByRole('button', { name: 'Kaydet' });
        expect(adapter.getRecord).toHaveBeenCalledWith(
          expect.objectContaining({ doctype: 'Project', name: 'P1' }),
        );
        await waitFor(() => expect(save).toBeEnabled());
        await userEvent.click(save);
        expect(adapter.saveRecord).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({
              lines: [expect.objectContaining({ name: 'Line-1', project: 'P2' })],
            }),
          }),
        );
      },
    );
    it.each(['Table', 'Table MultiSelect'])(
      'keeps a populated fetch_if_empty %s',
      async (fieldtype) => {
        const fields = [source!, title!];
        const { adapter } = renderForm({
          ...project,
          schema: {
            ...project.schema,
            fields: [
              { ...source!, default: 'P1' },
              {
                ...table,
                fieldtype,
                component: fieldtype === 'Table' ? 'table' : 'table-multiselect',
                fetch_from: 'project.lines',
                fetch_if_empty: true,
                default: [{ name: 'Local', title: 'Yerel' }] as unknown as string,
              },
            ],
          },
          child_tables: { Line: { ...project.schema, name: 'Line', fields } },
        });
        const save = await screen.findByRole('button', { name: 'Kaydet' });
        await userEvent.click(save);
        expect(adapter.getRecord).not.toHaveBeenCalled();
        expect(adapter.saveRecord).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({ lines: [{ name: 'Local', title: 'Yerel' }] }),
          }),
        );
      },
    );
    it.each(['Table', 'Table MultiSelect'])(
      'refetches %s after removing its last row',
      async (fieldtype) => {
        const { adapter } = renderForm({
          ...project,
          schema: {
            ...project.schema,
            fields: [
              { ...source!, default: 'P1' },
              {
                ...table,
                fieldtype,
                component: fieldtype === 'Table' ? 'table' : 'table-multiselect',
                fetch_from: 'project.lines',
                fetch_if_empty: true,
                default: [{ title: 'Yerel', project: 'P2' }] as unknown as string,
              },
            ],
          },
          child_tables: {
            Line: {
              ...project.schema,
              name: 'Line',
              fields: [source!, { ...title!, fetch_from: null }],
            },
          },
        });
        await screen.findByRole('button', { name: 'Kaydet' });
        vi.mocked(adapter.getRecord).mockResolvedValue({
          name: 'P1',
          lines: [{ title: 'Kaynak', project: 'P3' }],
        });
        if (fieldtype === 'Table') {
          await userEvent.click(screen.getByRole('button', { name: /kaldır|sil/i }));
          await screen.findByDisplayValue('Kaynak');
        } else {
          const selection = screen.getByText('P2').closest('.ant-select-selection-item')!;
          await userEvent.click(selection.querySelector('.ant-select-selection-item-remove')!);
          await screen.findByText('P3');
        }
      },
    );
    it.each(['Table', 'Table MultiSelect'])(
      'preserves saved assignments in a fetched %s',
      async (fieldtype) => {
        const fields = [
          {
            ...source!,
            fieldtype: 'Dynamic Link',
            fieldname: 'party',
            options: 'kind',
            component: 'dynamic-link',
            set_only_once: true,
          },
          { ...note!, fieldname: 'kind', fetch_from: null },
          { ...title!, fetch_from: 'party.title' },
          {
            ...note!,
            fieldname: 'code',
            fieldtype: 'Int',
            component: 'input-number',
            fetch_from: null,
            set_only_once: true,
          },
        ];
        const meta = {
          ...project,
          schema: {
            ...project.schema,
            fields: [
              source!,
              {
                ...table,
                fieldtype,
                component: fieldtype === 'Table' ? 'table' : 'table-multiselect',
                fetch_from: 'project.lines',
              },
            ],
          },
          child_tables: { Line: { ...project.schema, name: 'Line', fields } },
        };
        const saved = { name: 'R1', code: 0, party: 'A', kind: 'Customer' };
        const added = { name: 'R2', code: 9 };
        const adapter: RecordDataAdapter = {
          getDocTypeMeta: vi.fn(async () => meta),
          getRecord: vi.fn(async ({ name }) => {
            if (name === 'T1') return { name, lines: [saved] };
            if (name === 'P2')
              return {
                name,
                lines: [added, { name: 'R1', code: 9, party: 'B', kind: 'Supplier' }],
              };
            return { name, title: name };
          }),
          searchLink: vi.fn(async () => [{ value: 'P2', label: 'İkinci proje' }]),
          saveRecord: vi.fn(async () => ({ name: 'T1' })),
        };
        render(<RecordView doctype="Task" name="T1" adapter={adapter} />);
        await selectProject();
        expect(adapter.getRecord).toHaveBeenCalledWith(
          expect.objectContaining({ name: 'A', doctype: 'Customer' }),
        );
        await userEvent.click(screen.getByRole('button', { name: 'Kaydet' }));
        expect(adapter.saveRecord).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({ lines: [added, { ...saved, title: 'A' }] }),
          }),
        );
      },
    );
    it.each(['Table', 'Table MultiSelect'])(
      'waits for link lookups in a fetched %s',
      async (fieldtype) => {
        const { adapter } = renderForm({
          ...project,
          schema: {
            ...project.schema,
            fields: [
              { ...source!, default: 'P1' },
              {
                ...table,
                fieldtype,
                component: fieldtype === 'Table' ? 'table' : 'table-multiselect',
                fetch_from: 'project.lines',
                default: [{ name: 'Line-1', project: 'Old' }] as unknown as string,
              },
            ],
          },
          child_tables: {
            Line: {
              ...project.schema,
              name: 'Line',
              fields: [{ ...source!, set_only_once: true }, title!],
            },
          },
        });
        let finishOld!: () => void;
        let failFirst = true;
        let finish!: () => void;
        vi.mocked(adapter.getRecord).mockImplementation(async ({ name }) => {
          if (name === 'Old') {
            await new Promise<void>((resolve) => {
              finishOld = resolve;
            });
            return { name, title: 'Old' };
          }
          if (name === 'P1') return { name, lines: [{ name: 'Line-1', project: 'P2' }] };
          if (failFirst) {
            failFirst = false;
            throw new Error('offline');
          }
          await new Promise<void>((resolve) => {
            finish = resolve;
          });
          return { name, title: 'Fetched' };
        });
        const save = await screen.findByRole('button', { name: 'Kaydet' });
        await waitFor(() =>
          expect(adapter.getRecord).toHaveBeenCalledWith(expect.objectContaining({ name: 'P2' })),
        );
        expect(save).toBeDisabled();
        await userEvent.click(await screen.findByRole('button', { name: 'Yeniden dene' }));
        await act(async () => finishOld());
        expect(save).toBeDisabled();
        await act(async () => finish());
        await userEvent.click(save);
        expect(adapter.saveRecord).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({
              lines: [{ name: 'Line-1', project: 'P2', title: 'Fetched' }],
            }),
          }),
        );
      },
    );
    it.each(['Table', 'Table MultiSelect'])(
      'initializes prefilled %s rows again after discard',
      async (fieldtype) => {
        const fields = [source!, title!];
        const meta = {
          ...project,
          schema: {
            ...project.schema,
            fields: [
              {
                ...table,
                fieldtype,
                component: fieldtype === 'Table' ? 'table' : 'table-multiselect',
                // Supply initial row data at the adapter boundary.
                default: [{ project: 'P1' }, { project: 'P2' }] as unknown as string,
              },
            ],
          },
          child_tables: { Line: { ...project.schema, name: 'Line', fields } },
        };
        const { adapter } = renderForm(meta);
        const replies: (() => void)[] = [];
        vi.mocked(adapter.getRecord).mockImplementation(
          ({ name }) =>
            new Promise((resolve) => replies.push(() => resolve({ name, title: name }))),
        );
        const save = await screen.findByRole('button', { name: 'Kaydet' });
        expect(replies).toHaveLength(2);
        expect(save).toBeDisabled();
        await act(async () => replies[0]!());
        await userEvent.click(screen.getByRole('button', { name: 'Vazgeç' }));
        expect(replies).toHaveLength(4);
        await act(async () => {
          replies[1]!();
          replies[2]!();
        });
        expect(save).toBeDisabled();
        await act(async () => replies[3]!());
        await userEvent.click(save);
        expect(adapter.saveRecord).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({
              lines: [
                { project: 'P1', title: 'P1' },
                { project: 'P2', title: 'P2' },
              ],
            }),
          }),
        );
      },
    );
    it('ignores a removed row response while another row still owes a lookup', async () => {
      const adapter = mount(
        [
          { ...source!, fieldtype: 'Dynamic Link', options: 'kind', component: 'dynamic-link' },
          { ...title! },
          { ...note!, fieldname: 'kind', default: 'Project', fetch_from: null },
        ],
        { kind: 'Project', title: 'Eski' },
      );
      await screen.findByDisplayValue('Eski');
      const replies: ((title: string) => void)[] = [];
      vi.mocked(adapter.getRecord).mockImplementation(
        () =>
          new Promise((resolve) => {
            replies.push((title) => resolve({ name: 'P2', title }));
          }),
      );
      await selectProject();
      await userEvent.click(screen.getByRole('button', { name: /satır ekle/i }));
      vi.mocked(adapter.searchLink).mockResolvedValue([
        { value: 'P2', label: 'Yeni satır projesi' },
      ]);
      await userEvent.click(screen.getAllByRole('combobox')[1]!);
      await userEvent.click(
        await screen.findByText('Yeni satır projesi', { selector: '.rv-link-option span' }),
      );
      expect(replies).toHaveLength(2);
      await userEvent.click(screen.getAllByRole('button', { name: /kaldır|sil/i })[0]!);
      await act(async () => replies[0]!('Silinen'));
      expect(screen.queryByDisplayValue('Silinen')).toBeNull();
      expect(screen.getByRole('button', { name: 'Kaydet' })).toBeDisabled();
      await act(async () => replies[1]!('Yeni'));
      await screen.findByDisplayValue('Yeni');
      expect(screen.getByRole('button', { name: 'Kaydet' })).toBeEnabled();
    });
  }
  it.each([false, true])(
    'locks the saved dynamic link controller (override: %s)',
    async (override) => {
      const registry = createRecordOverrideRegistry([
        {
          doctype: child ? 'Line' : 'Task',
          fields: {
            kind: ({ value, readOnly, onChange }) => (
              <input
                aria-label="Özel tür"
                readOnly={readOnly}
                value={String(value)}
                onChange={(event) => onChange(event.target.value)}
              />
            ),
          },
        },
      ]);
      const adapter = mount(
        [
          { ...title!, fieldname: 'kind', fetch_from: null },
          {
            ...source!,
            fieldname: 'party',
            fieldtype: 'Dynamic Link',
            component: 'dynamic-link',
            options: 'kind',
            set_only_once: true,
          },
        ],
        { kind: 'Customer', party: 'A' },
        override
          ? {
              wrapper: ({ children }) => (
                <RecordOverrideProvider value={registry}>{children}</RecordOverrideProvider>
              ),
            }
          : undefined,
      );
      const controller = await screen.findByDisplayValue('Customer');
      if (override) expect(controller).toHaveAccessibleName('Özel tür');
      expect(controller).toHaveAttribute('readonly');
      fireEvent.change(controller, {
        target: { value: 'Supplier' },
      });
      expect(screen.getByRole('textbox')).toHaveValue('Customer');
      expect(adapter.getRecord).toHaveBeenCalledTimes(1);
    },
  );
  it('fills an optional destination cleared after a successful read', async () => {
    const adapter = mount([source!, note!], { project: 'P1' });
    await screen.findByRole('combobox');
    let finish!: () => void;
    const linked = { name: 'P2', note: 'Kaynak' };
    vi.mocked(adapter.getRecord)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = () => resolve(linked);
          }),
      )
      .mockResolvedValue(linked);
    await selectProject();
    const input = screen.getByRole('textbox');
    fireEvent.change(input, { target: { value: 'Yerel' } });
    await act(async () => finish());
    expect(input).toHaveValue('Yerel');
    fireEvent.change(input, { target: { value: '' } });
    await screen.findByDisplayValue('Kaynak');
  });

  it('transfers an outstanding lookup to the replacement adapter', async () => {
    const adapter = mount([source!, title!], { project: 'P1', title: 'Eski' });
    await screen.findByDisplayValue('Eski');
    let stale!: () => void;
    vi.mocked(adapter.getRecord).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          stale = () => resolve({ name: 'P2', title: 'Eski yanıt' });
        }),
    );
    await selectProject();
    let finish!: () => void;
    const next = {
      ...adapter,
      getRecord: vi.fn<RecordDataAdapter['getRecord']>((args) =>
        args.doctype === 'Task'
          ? adapter.getRecord(args)
          : new Promise((resolve) => {
              finish = () => resolve({ name: 'P2', title: 'Yeni yanıt' });
            }),
      ),
    };
    adapter.replace(next);
    await act(async () => stale());
    expect(screen.getByDisplayValue('Eski')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Kaydet' })).toBeDisabled();
    await waitFor(() =>
      expect(next.getRecord).toHaveBeenCalledWith(expect.objectContaining({ name: 'P2' })),
    );
    await act(async () => finish());
    await screen.findByDisplayValue('Yeni yanıt');
    expect(screen.getByRole('button', { name: 'Kaydet' })).toBeEnabled();
  });
  it('blocks a failed read only while its destination needs the value', async () => {
    const adapter = mount([source!, note!], { project: 'P1' });
    await screen.findByRole('combobox');
    vi.mocked(adapter.getRecord).mockRejectedValueOnce(new Error('offline'));
    await selectProject();
    const save = screen.getByRole('button', { name: 'Kaydet' });
    expect(save).toBeDisabled();
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Yerel' } });
    expect(save).toBeEnabled();
    vi.mocked(adapter.getRecord).mockRejectedValueOnce(new Error('offline again'));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '' } });
    expect(save).toBeDisabled();
    fireEvent.submit(save.closest('form')!);
    expect(adapter.saveRecord).not.toHaveBeenCalled();
    expect(adapter.getRecord).toHaveBeenCalledTimes(3);
    vi.mocked(adapter.getRecord).mockResolvedValueOnce({ name: 'P2', note: 'Kaynak' });
    await userEvent.click(await screen.findByRole('button', { name: 'Yeniden dene' }));
    await screen.findByDisplayValue('Kaynak');
    expect(save).toBeEnabled();
  });
  it('retries the selected link without losing local edits', async () => {
    const adapter = mount([source!, title!, note!], { project: 'P1', title: 'Eski' });
    await screen.findByDisplayValue('Eski');
    vi.mocked(adapter.getRecord).mockRejectedValueOnce(new Error('offline'));
    await selectProject();
    const noteInput = screen.getAllByRole('textbox')[1]!;
    fireEvent.change(noteInput, { target: { value: 'Yerel' } });
    vi.mocked(adapter.getRecord).mockResolvedValueOnce({
      name: 'P2',
      title: 'Yeni',
      note: 'Kaynak',
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Yeniden dene' }));
    await screen.findByDisplayValue('Yeni');
    expect(noteInput).toHaveValue('Yerel');
    expect(adapter.getRecord).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'P2' }));
    expect(screen.getByRole('button', { name: 'Kaydet' })).toBeEnabled();
  });
  it('skips a read when all destinations retain their values', async () => {
    const adapter = mount([source!, note!, { ...title!, set_only_once: true }], {
      project: 'P1',
      note: 'Yerel',
      title: 'Sabit',
    });
    await selectProject();
    expect(adapter.getRecord).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Kaydet' })).toBeEnabled();
  });
});
