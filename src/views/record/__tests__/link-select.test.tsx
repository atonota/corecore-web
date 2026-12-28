import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { RECORD_LINK_SEARCH_DEBOUNCE_MS } from '../tokens';
import { CatalogField } from '../catalog';
import { resolveCatalogEntry } from '../catalogRegistry';
import { RecordLinkProvider, type RecordLinkRenderer } from '../recordLink';
import type { DocField, DocTypeMeta, LinkOption, RecordDataAdapter } from '../types';

/**
 * The backend sends the `link-select` component name for link fields
 * (`platform_core/shell/catalog.py`, FIELD_COMPONENTS). The UI must recognise this name.
 */
const META: DocTypeMeta = {
  schema: {
    name: 'Örnek Kayıt',
    module: 'Örnek',
    sensitivity: 'standard',
    fields: [],
    title_field: 'title',
    search_fields: 'title',
    sort_field: null,
  },
  child_tables: {},
  catalog_version: 2,
  meta_hash: 'aaaa',
  perm_version: 'bbbb',
  mobile_cache_allowed: false,
};

function linkField(overrides: Partial<DocField> = {}): DocField {
  return {
    fieldname: 'ilgili_kayit',
    fieldtype: 'Link',
    label: 'İlgili kayıt',
    options: 'Örnek Kayıt',
    read_only: false,
    component: 'link-select',
    sensitivity: 'standard',
    ...overrides,
  };
}

function adapterWith(searchLink: RecordDataAdapter['searchLink']): RecordDataAdapter {
  return { getDocTypeMeta: vi.fn(), getRecord: vi.fn(), saveRecord: vi.fn(), searchLink };
}

const renderLink: RecordLinkRenderer = (target, children) => (
  <a href={`/ornek/${encodeURIComponent(target.doctype)}/${encodeURIComponent(target.name)}`}>
    {children}
  </a>
);

describe('bağlantı alanı: arka ucun link-select bileşen adı', () => {
  it('IME yazımı bitince bir kez arar ve Türkçe harfleri bekletmez', async () => {
    const searchLink = vi.fn<RecordDataAdapter['searchLink']>().mockResolvedValue([]);
    render(
      <CatalogField
        field={linkField()}
        value=""
        doc={{ ilgili_kayit: '' }}
        doctype="Örnek Kayıt"
        meta={META}
        adapter={adapterWith(searchLink)}
        locale="tr"
        onChange={vi.fn()}
      />,
    );
    const input = screen.getByRole('combobox');
    await userEvent.click(input);
    searchLink.mockClear();
    fireEvent.compositionStart(input);
    for (const value of ['に', 'にほ', 'にほん']) fireEvent.change(input, { target: { value } });
    await new Promise((resolve) => setTimeout(resolve, RECORD_LINK_SEARCH_DEBOUNCE_MS + 50));
    expect(searchLink).not.toHaveBeenCalled();
    fireEvent.compositionEnd(input, { data: 'にほん' });
    await waitFor(() => expect(searchLink).toHaveBeenCalledTimes(1));
    expect(searchLink.mock.calls[0]?.[0].txt).toBe('にほん');
    for (const value of ['ğ', 'ğü']) {
      fireEvent.change(input, { target: { value } });
      await waitFor(() => expect(searchLink.mock.calls.at(-1)?.[0].txt).toBe(value));
    }
    expect(searchLink).toHaveBeenCalledTimes(3);
  });
  it('Link alanı link-select adıyla desteklenir', () => {
    const entry = resolveCatalogEntry({ fieldtype: 'Link', component: 'link-select' });
    expect(entry.supported).toBe(true);
    expect(entry.canonicalType).toBe('Link');
  });

  it('Dynamic Link alanı link-select adıyla desteklenir', () => {
    const entry = resolveCatalogEntry({ fieldtype: 'Dynamic Link', component: 'link-select' });
    expect(entry.supported).toBe(true);
    expect(entry.canonicalType).toBe('Dynamic Link');
  });

  it('hedef türü boşken Dynamic Link alanında "Önce bağlı belge türünü seçin" metni görünür', () => {
    render(
      <CatalogField
        field={linkField({
          fieldtype: 'Dynamic Link',
          component: 'link-select',
          options: 'hedef_turu',
        })}
        value=""
        doc={{ hedef_turu: '', ilgili_kayit: '' }}
        doctype="Örnek Kayıt"
        meta={META}
        adapter={adapterWith(vi.fn())}
        locale="tr"
        onChange={vi.fn()}
      />,
    );

    expect(screen.queryByText(/Desteklenmeyen alan/)).toBeNull();
    expect(screen.getByText('Önce bağlı belge türünü seçin')).toBeInTheDocument();
  });

  it('düzenlemede "Desteklenmeyen alan" yerine arayan seçim alanı çizilir', async () => {
    const user = userEvent.setup();
    const searchLink = vi.fn(async (): Promise<readonly LinkOption[]> => [
      { value: 'ORNEK-0002', label: 'Örnek veri 2' },
    ]);
    const onChange = vi.fn();
    render(
      <CatalogField
        field={linkField()}
        value=""
        doc={{ ilgili_kayit: '' }}
        doctype="Örnek Kayıt"
        meta={META}
        adapter={adapterWith(searchLink)}
        locale="tr"
        onChange={onChange}
      />,
    );

    expect(screen.queryByText(/Desteklenmeyen alan/)).toBeNull();
    const combobox = screen.getByRole('combobox', { name: /İlgili kayıt/ });
    await user.click(combobox);
    await user.keyboard('veri');
    await waitFor(() =>
      expect(searchLink).toHaveBeenCalledWith(
        expect.objectContaining({ doctype: 'Örnek Kayıt', txt: 'veri' }),
      ),
    );
    // Keyboard selection is tested in a real browser (src/app/e2e/panel-link.spec.ts).
    await user.click(await screen.findByText('Örnek veri 2'));
    expect(onChange).toHaveBeenCalledWith('ilgili_kayit', 'ORNEK-0002');
  });
});

describe('bağlantı alanı: salt okunur görünüm', () => {
  it('hedef kaydın adını bağlantı olarak gösterir ve sunucuya istek atmaz', () => {
    const searchLink = vi.fn();
    render(
      <RecordLinkProvider value={renderLink}>
        <CatalogField
          field={linkField({ read_only: true })}
          value="ORNEK-0001"
          doc={{ ilgili_kayit: 'ORNEK-0001' }}
          doctype="Örnek Kayıt"
          meta={META}
          adapter={adapterWith(searchLink)}
          locale="tr"
          onChange={vi.fn()}
        />
      </RecordLinkProvider>,
    );

    const link = screen.getByRole('link', { name: 'ORNEK-0001' });
    expect(link.getAttribute('href')).toBe(
      `/ornek/${encodeURIComponent('Örnek Kayıt')}/ORNEK-0001`,
    );
    expect(screen.queryByRole('combobox')).toBeNull();
    // The read-only view requests no other data of the target record. No unpermitted record leaks.
    expect(searchLink).not.toHaveBeenCalled();
  });

  it('bağlantı kurucusu yoksa adı düz metin olarak gösterir', () => {
    render(
      <CatalogField
        field={linkField({ read_only: true })}
        value="ORNEK-0001"
        doc={{ ilgili_kayit: 'ORNEK-0001' }}
        doctype="Örnek Kayıt"
        meta={META}
        adapter={adapterWith(vi.fn())}
        locale="tr"
        onChange={vi.fn()}
      />,
    );
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText('ORNEK-0001')).toBeTruthy();
  });

  it('değer boşsa boş işareti gösterir ve bağlantı çizmez', () => {
    render(
      <RecordLinkProvider value={renderLink}>
        <CatalogField
          field={linkField({ read_only: true })}
          value={null}
          doc={{ ilgili_kayit: null }}
          doctype="Örnek Kayıt"
          meta={META}
          adapter={adapterWith(vi.fn())}
          locale="tr"
          onChange={vi.fn()}
        />
      </RecordLinkProvider>,
    );
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText('—')).toBeTruthy();
  });
});
