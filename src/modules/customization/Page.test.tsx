// G-97 part 2 (AJA-2492, AJA-2534): unit tests for the customisation page.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ThemeModeContext } from '@/app/theme-mode';
import { contrastRatio } from '@/design/color';
import { danger, darkPalette, palette } from '@/design/tokens';
import {
  RecordApiError,
  type DocTypeMeta,
  type RecordDataAdapter,
  type RecordDocument,
} from '@/views/record';

import { ModuleProvider, type ModuleClient } from '../runtime';
import CustomizationPage from './Page';
import type { CustomizationClient } from './client';
import type { FieldPropertyState } from './model';

const TARGET = 'Örnek Kayıt';

function targetMeta(hidden = false): DocTypeMeta {
  return {
    catalog_version: 2,
    child_tables: {},
    meta_hash: 'a'.repeat(64),
    perm_version: 'b'.repeat(64),
    mobile_cache_allowed: false,
    schema: {
      name: TARGET,
      module: 'Custom',
      title_field: null,
      search_fields: '',
      sort_field: null,
      sensitivity: 'standard',
      fields: [
        {
          fieldname: 'aciklama',
          fieldtype: 'Data',
          label: 'Açıklama',
          read_only: false,
          hidden,
          component: 'input',
          sensitivity: 'standard',
        },
      ],
    },
  } as DocTypeMeta;
}

const customFieldMeta: DocTypeMeta = {
  catalog_version: 2,
  child_tables: {},
  meta_hash: 'c'.repeat(64),
  perm_version: 'd'.repeat(64),
  mobile_cache_allowed: false,
  schema: {
    name: 'Custom Field',
    module: 'Custom',
    title_field: null,
    search_fields: '',
    sort_field: null,
    sensitivity: 'standard',
    fields: [
      {
        fieldname: 'dt',
        fieldtype: 'Link',
        label: 'Belge türü',
        options: 'DocType',
        reqd: true,
        read_only: false,
        component: 'link-select',
        sensitivity: 'standard',
      },
      {
        fieldname: 'label',
        fieldtype: 'Data',
        label: 'Etiket',
        reqd: true,
        read_only: false,
        component: 'input',
        sensitivity: 'standard',
      },
    ],
  },
} as DocTypeMeta;

function makeClient(
  overrides: {
    adapter?: Partial<RecordDataAdapter>;
    client?: Partial<CustomizationClient>;
    state?: () => FieldPropertyState;
  } = {},
) {
  let hidden = false;
  const getDocTypeMeta = vi.fn(async ({ doctype }: { doctype: string }) =>
    doctype === 'Custom Field' ? customFieldMeta : targetMeta(hidden),
  );
  const saveRecord = vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({
    name: `${TARGET}-custom_ek`,
    modified: '2026-11-28 10:00:00',
    ...data,
  }));
  const adapter: RecordDataAdapter = {
    getDocTypeMeta,
    getRecord: vi.fn(),
    saveRecord,
    searchLink: vi.fn(async () => []),
    ...overrides.adapter,
  };
  const client: CustomizationClient = {
    createAdapter: vi.fn(() => ({ ...adapter })),
    listDocTypes: vi.fn(async () => [TARGET]),
    listCustomFieldnames: vi.fn(async () => new Set<string>()),
    listFieldProperties: vi.fn(async () =>
      overrides.state
        ? overrides.state()
        : {
            fields: new Map([['aciklama', { system: false, hiddenLocked: false }]]),
            properties: [],
          },
    ),
    setFieldProperty: vi.fn(async (change) => {
      if (change.property === 'hidden') hidden = Boolean(change.value);
    }),
    removeFieldProperty: vi.fn(async () => undefined),
    listWorkspaces: vi.fn(async () => [
      { name: 'HR', title: 'İnsan kaynakları', hidden: false, sequence: 2, locked: false },
    ]),
    setWorkspaceLayout: vi.fn(async () => undefined),
    resetWorkspaceLayout: vi.fn(async () => undefined),
    ...overrides.client,
  };
  return { client, adapter, getDocTypeMeta, saveRecord };
}

function renderPage(
  client: CustomizationClient,
  options: { locale?: 'tr' | 'en'; theme?: 'light' | 'dark' } = {},
) {
  const mode = options.theme ?? 'light';
  const moduleClient: ModuleClient = { customization: () => Promise.resolve(client) };
  return render(
    <ThemeModeContext.Provider value={{ choice: mode, resolved: mode, setChoice: vi.fn() }}>
      <ModuleProvider
        value={{
          tenant: 'example-site',
          user: 'user@example.invalid',
          mode: 'example',
          locale: options.locale ?? 'tr',
          client: moduleClient,
        }}
      >
        <CustomizationPage />
      </ModuleProvider>
    </ThemeModeContext.Provider>,
  );
}

async function chooseDoctype(option = TARGET) {
  const select = await screen.findByLabelText('Belge türü');
  fireEvent.mouseDown(select);
  const items = await screen.findAllByText(option, { selector: '.ant-select-item-option-content' });
  fireEvent.click(items[items.length - 1]!);
  await screen.findByRole('list', { name: 'Alanlar' });
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Özelleştirme sayfası birim testleri', () => {
  it('form doğrulama hataları açık ve koyu temada merkezi danger metin rengini kullanır', async () => {
    for (const mode of ['light', 'dark'] as const) {
      const { client } = makeClient();
      const { container, unmount } = renderPage(client, { theme: mode });
      await chooseDoctype();

      fireEvent.click(screen.getByRole('button', { name: 'Yeniden adlandır' }));
      const renameInput = screen.getByLabelText('Yeni ad');
      fireEvent.change(renameInput, { target: { value: '   ' } });
      fireEvent.click(screen.getByRole('button', { name: 'Adı kaydet' }));
      expect(await screen.findByText('Yeni bir ad yazın.')).toBeTruthy();

      const wrapper = container.querySelector<HTMLElement>('[style*="--customization-error"]');
      expect(wrapper?.style.getPropertyValue('--customization-error'), mode).toBe(
        danger[mode].color,
      );
      const surface = mode === 'light' ? palette.light.panel : darkPalette.panel;
      expect(contrastRatio(danger[mode].color, surface), mode).toBeGreaterThanOrEqual(4.5);
      unmount();
    }
  });

  it('form kapandıktan sonra reddedilen alan ekleme isteği hatayı üst bildirimde gösterir', async () => {
    let rejectSave!: (reason: unknown) => void;
    const { client } = makeClient({
      adapter: {
        saveRecord: vi.fn(
          () =>
            new Promise<RecordDocument>((_, reject) => {
              rejectSave = reject;
            }),
        ),
      },
    });
    renderPage(client);
    await chooseDoctype();

    fireEvent.click(screen.getByRole('button', { name: 'Alan ekle' }));
    const form = await screen.findByRole('region', { name: 'Yeni alan' });
    fireEvent.change(within(form).getByLabelText(/^Etiket/), {
      target: { value: 'Müşteri numarası' },
    });
    fireEvent.click(within(form).getByRole('button', { name: 'Alanı ekle' }));
    await waitFor(() => expect(rejectSave).toBeTypeOf('function'));

    // Close the form before the server rejects the request.
    fireEvent.click(within(form).getByRole('button', { name: 'Formu kapat' }));
    expect(screen.queryByRole('region', { name: 'Yeni alan' })).toBeNull();

    rejectSave(
      new RecordApiError({ code: 'unauthorized', status: 403, message: 'Permission denied' }),
    );
    expect(
      await screen.findByText(
        'Sunucu bu değişikliği kabul etmedi. Bu ayarı değiştirme izniniz yok.',
      ),
    ).toBeTruthy();
  });

  it('yeni alan formu açıkken alan gizlemek Custom Field tanımını yeniden çekmez', async () => {
    const { client, getDocTypeMeta } = makeClient();
    renderPage(client);
    await chooseDoctype();

    fireEvent.click(screen.getByRole('button', { name: 'Alan ekle' }));
    const form = await screen.findByRole('region', { name: 'Yeni alan' });
    await within(form).findByLabelText(/^Etiket/);

    const customMetaCalls = () =>
      getDocTypeMeta.mock.calls.filter(([arg]) => arg.doctype === 'Custom Field').length;
    expect(customMetaCalls()).toBe(1);

    fireEvent.click(screen.getByRole('button', { name: 'Gizle' }));
    await screen.findByText('Alan gizlendi.');
    expect(customMetaCalls()).toBe(1);
  });

  it('yenilenen listede kilitlenen alanın odak isteği takılı kalmaz', async () => {
    let lockedAfterSave = false;
    const { client } = makeClient({
      client: {
        setFieldProperty: vi.fn(async () => {
          lockedAfterSave = true;
        }),
      },
      state: () => ({
        fields: new Map([['aciklama', { system: false, hiddenLocked: lockedAfterSave }]]),
        properties: [],
      }),
    });
    renderPage(client);
    await chooseDoctype();

    const hideBtn = screen.getByRole('button', { name: 'Gizle' });
    hideBtn.focus();
    fireEvent.click(hideBtn);
    await screen.findByText('Alan gizlendi.');
    expect(screen.queryByRole('button', { name: 'Göster' })).toBeNull();

    // Open and close the add-field form; focus must still return to "Alan ekle".
    const addBtn = screen.getByRole('button', { name: 'Alan ekle' });
    addBtn.focus();
    fireEvent.click(addBtn);
    const form = await screen.findByRole('region', { name: 'Yeni alan' });
    const closeBtn = within(form).getByRole('button', { name: 'Formu kapat' });
    closeBtn.focus();
    fireEvent.click(closeBtn);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Alan ekle' })).toHaveFocus());
  });

  it('giriş kutuları ortak metin kurallarını kullanır ve IME sırasında Enter göndermez', async () => {
    const { client } = makeClient();
    renderPage(client);
    await chooseDoctype();

    fireEvent.click(screen.getByRole('button', { name: 'Yeniden adlandır' }));
    const renameInput = screen.getByLabelText('Yeni ad');
    // Native maxlength splits multi-code-unit graphemes; PlainInput enforces the limit via Intl.Segmenter instead.
    expect(renameInput).not.toHaveAttribute('maxlength');
    expect(fireEvent.keyDown(renameInput, { key: 'Enter', isComposing: true })).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Düzenle' }));
    const orderInput = screen.getByLabelText('Sıra');
    expect(fireEvent.keyDown(orderInput, { key: 'Enter', isComposing: true })).toBe(false);
  });

  it('WebKit gibi tıklamada odak almayan düğmeye kapanışta odak döner ve yeni odağı çalmaz', async () => {
    const { client } = makeClient();
    renderPage(client);
    await chooseDoctype();

    // Simulate WebKit pointer click: `document.activeElement` stays on `document.body` during `click`.
    (document.activeElement as HTMLElement | null)?.blur?.();
    const editBtn = screen.getByRole('button', { name: 'Düzenle' });
    fireEvent.click(editBtn);
    const menuForm = await screen.findByRole('region', { name: 'İnsan kaynakları' });
    fireEvent.click(within(menuForm).getByRole('button', { name: 'Formu kapat' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Düzenle' })).toHaveFocus());

    // Open rename form, close it, and immediately focus "Alan ekle" before rAF fires.
    const renameBtn = screen.getByRole('button', { name: 'Yeniden adlandır' });
    renameBtn.focus();
    fireEvent.click(renameBtn);
    const renameForm = await screen.findByRole('region', { name: 'Alanı yeniden adlandır' });
    fireEvent.click(within(renameForm).getByRole('button', { name: 'Formu kapat' }));
    const addBtn = screen.getByRole('button', { name: 'Alan ekle' });
    addBtn.focus();
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(addBtn).toHaveFocus();
  });

  it('koyu temada yeni alan formu koyu RecordView temasıyla çizilir', async () => {
    const { client } = makeClient();
    const { container } = renderPage(client, { theme: 'dark' });
    await chooseDoctype();

    fireEvent.click(screen.getByRole('button', { name: 'Alan ekle' }));
    const form = await screen.findByRole('region', { name: 'Yeni alan' });
    await within(form).findByLabelText(/^Etiket/);
    expect(container.querySelector('.rv-root')).toHaveAttribute('data-theme', 'dark');
  });

  it('önceki odak başka bir giriş kutusundayken açılan form odağı ilk denetime taşır', async () => {
    const { client } = makeClient();
    renderPage(client);
    await chooseDoctype();

    fireEvent.click(screen.getByRole('button', { name: 'Yeniden adlandır' }));
    const renameInput = screen.getByLabelText('Yeni ad');
    expect(renameInput).toHaveFocus();

    // Opening the menu form while an input holds focus must still move focus into the new form.
    fireEvent.click(screen.getByRole('button', { name: 'Düzenle' }));
    const menuForm = await screen.findByRole('region', { name: 'İnsan kaynakları' });
    expect(within(menuForm).getByRole('checkbox', { name: 'Menüde gizle' })).toHaveFocus();
  });

  it('yeni alan formunda odak girişteyken geciken kayıt tamamlanınca odak Alan ekle düğmesine döner ve aynı adlı kayıtlar karışmaz', async () => {
    const resolvers: ((doc: RecordDocument) => void)[] = [];
    const { client } = makeClient({
      adapter: {
        saveRecord: vi.fn(
          () =>
            new Promise<RecordDocument>((resolve) => {
              resolvers.push(resolve);
            }),
        ),
      },
    });
    renderPage(client);
    await chooseDoctype();

    // First save: close form, open second form, start second save, resolve with identical record names.
    fireEvent.click(screen.getByRole('button', { name: 'Alan ekle' }));
    const firstForm = await screen.findByRole('region', { name: 'Yeni alan' });
    fireEvent.change(within(firstForm).getByLabelText(/^Etiket/), { target: { value: 'Alan 1' } });
    fireEvent.click(within(firstForm).getByRole('button', { name: 'Alanı ekle' }));
    await waitFor(() => expect(resolvers).toHaveLength(1));
    fireEvent.click(within(firstForm).getByRole('button', { name: 'Formu kapat' }));

    fireEvent.click(screen.getByRole('button', { name: 'Alan ekle' }));
    const secondForm = await screen.findByRole('region', { name: 'Yeni alan' });
    const secondLabel = await within(secondForm).findByLabelText(/^Etiket/);
    secondLabel.focus();
    fireEvent.change(secondLabel, { target: { value: 'Alan 2' } });
    fireEvent.submit(secondForm.querySelector('form')!);
    await waitFor(() => expect(resolvers).toHaveLength(2));

    // Resolve both saves in the same turn with the same record name while the second form is open.
    const sameDoc: RecordDocument = {
      name: `${TARGET}-custom_ayni`,
      modified: '2026-11-28 10:00:00',
      dt: TARGET,
      label: 'Alan',
    };
    resolvers[0]!(sameDoc);
    resolvers[1]!(sameDoc);
    expect(await screen.findByText('Alan eklendi.')).toBeTruthy();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Alan ekle' })).toHaveFocus());
  });

  it('menü sıra alanı onaltılık, bilimsel gösterim ve eksi sıfırı reddeder', async () => {
    const setWorkspaceLayout = vi.fn(async () => undefined);
    const { client } = makeClient({ client: { setWorkspaceLayout } });
    renderPage(client);

    fireEvent.click(await screen.findByRole('button', { name: 'Düzenle' }));
    const orderInput = screen.getByLabelText('Sıra');
    for (const bad of ['0x10', '1e2', '-0']) {
      fireEvent.change(orderInput, { target: { value: bad } });
      fireEvent.click(screen.getByRole('button', { name: 'Menüyü kaydet' }));
      expect(
        await screen.findByText('Sıra 0 ya da daha büyük bir sayı olmalıdır.'),
        bad,
      ).toBeTruthy();
    }
    expect(setWorkspaceLayout).not.toHaveBeenCalled();

    fireEvent.change(orderInput, { target: { value: '2,5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Menüyü kaydet' }));
    await waitFor(() =>
      expect(setWorkspaceLayout).toHaveBeenCalledWith('HR', { hidden: false, sequence: 2.5 }, {}),
    );
  });

  it('liste yenilenirken açılıp kapatılan yeni alan formu odağı Alan ekle düğmesine döndürür', async () => {
    let releaseReload!: (state: FieldPropertyState) => void;
    let callCount = 0;
    const { client } = makeClient({
      client: {
        listFieldProperties: vi.fn(() => {
          callCount += 1;
          const next: FieldPropertyState = {
            fields: new Map([['aciklama', { system: false, hiddenLocked: false }]]),
            properties: [],
          };
          if (callCount === 1) return Promise.resolve(next);
          return new Promise<FieldPropertyState>((resolve) => {
            releaseReload = resolve;
          });
        }),
      },
    });
    renderPage(client);
    await chooseDoctype();

    // Hide a field so `focusAfterLoad` queues `toggle:aciklama` while the list reload stays in flight.
    const hideBtn = screen.getByRole('button', { name: 'Gizle' });
    hideBtn.focus();
    fireEvent.click(hideBtn);
    await screen.findByText('Alan gizlendi.');
    expect(releaseReload).toBeTypeOf('function');

    // Open and close "Alan ekle" before the reload resolves; focus must return to "Alan ekle" and stay there.
    const addBtn = screen.getByRole('button', { name: 'Alan ekle' });
    addBtn.focus();
    fireEvent.click(addBtn);
    const form = await screen.findByRole('region', { name: 'Yeni alan' });
    const closeBtn = within(form).getByRole('button', { name: 'Formu kapat' });
    closeBtn.focus();
    fireEvent.click(closeBtn);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Alan ekle' })).toHaveFocus());

    releaseReload({
      fields: new Map([['aciklama', { system: false, hiddenLocked: false }]]),
      properties: [],
    });
    await screen.findByRole('button', { name: 'Göster' });
    expect(screen.getByRole('button', { name: 'Alan ekle' })).toHaveFocus();
  });

  it('yeni alan formu açıkken klavyeyle alan gizlenince odak yenilenen Göster düğmesine döner', async () => {
    const { client } = makeClient();
    renderPage(client);
    await chooseDoctype();

    fireEvent.click(screen.getByRole('button', { name: 'Alan ekle' }));
    await screen.findByRole('region', { name: 'Yeni alan' });

    const hideBtn = screen.getByRole('button', { name: 'Gizle' });
    hideBtn.focus();
    fireEvent.click(hideBtn);
    // Simulate list unmount dropping focus back to `document.body` while reloading.
    (document.activeElement as HTMLElement | null)?.blur?.();

    const showBtn = await screen.findByRole('button', { name: 'Göster' });
    await waitFor(() => expect(showBtn).toHaveFocus());
  });

  it('açık yeni alan formunda kayıt başarısız olunca üstteki eski başarı bildirimi temizlenir', async () => {
    let shouldFail = false;
    const { client } = makeClient({
      adapter: {
        saveRecord: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          if (shouldFail) {
            throw new RecordApiError({
              code: 'unauthorized',
              status: 403,
              message: 'Permission denied',
            });
          }
          return { name: `${TARGET}-custom_ilk`, modified: '2026-11-28 10:00:00', ...data };
        }),
      },
    });
    renderPage(client);
    await chooseDoctype();

    // First field succeeds and leaves "Alan eklendi." in the top status line.
    fireEvent.click(screen.getByRole('button', { name: 'Alan ekle' }));
    const firstForm = await screen.findByRole('region', { name: 'Yeni alan' });
    fireEvent.change(within(firstForm).getByLabelText(/^Etiket/), {
      target: { value: 'İlk alan' },
    });
    fireEvent.click(within(firstForm).getByRole('button', { name: 'Alanı ekle' }));
    expect(await screen.findByText('Alan eklendi.')).toBeTruthy();

    // Second field fails while the form remains open; the stale "Alan eklendi." status must disappear.
    shouldFail = true;
    fireEvent.click(screen.getByRole('button', { name: 'Alan ekle' }));
    const secondForm = await screen.findByRole('region', { name: 'Yeni alan' });
    fireEvent.change(within(secondForm).getByLabelText(/^Etiket/), {
      target: { value: 'İkinci alan' },
    });
    fireEvent.click(within(secondForm).getByRole('button', { name: 'Alanı ekle' }));
    await waitFor(() => expect(screen.queryByText('Alan eklendi.')).toBeNull());
  });
});
