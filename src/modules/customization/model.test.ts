// G-97 part 2 (AJA-2492, AJA-2534): rules for the customisation screen. Written before the code.
import { describe, expect, it, vi } from 'vitest';

import { moduleAllowed } from '@/shell/nav';
import type { DocTypeMeta, RecordDataAdapter, SaveRecordParams } from '@/views/record';
import { RecordApiError } from '@/views/record';

import {
  CUSTOMIZATION_DOCTYPES,
  CUSTOMIZATION_PATH,
  fieldRows,
  isSystemField,
  scopedCustomizationAdapter,
  type FieldPropertyState,
} from './model';

function meta(name: string, fields: { fieldname: string; fieldtype?: string }[]): DocTypeMeta {
  return {
    catalog_version: 2,
    child_tables: {},
    meta_hash: 'd'.repeat(64),
    perm_version: 'e'.repeat(64),
    mobile_cache_allowed: false,

    schema: {
      name,
      module: 'Custom',
      title_field: null,
      search_fields: '',
      sort_field: null,
      sensitivity: 'standard',
      fields: fields.map((field) => ({
        fieldname: field.fieldname,
        fieldtype: field.fieldtype ?? 'Data',
        label: field.fieldname,
        read_only: false,
        component: 'input',
        sensitivity: 'standard',
      })),
    },
  } as DocTypeMeta;
}

function fakeAdapter(existing: Record<string, { name: string; modified: string }> = {}) {
  const saved: SaveRecordParams[] = [];
  const adapter: RecordDataAdapter = {
    getDocTypeMeta: vi.fn(async ({ doctype }) => {
      if (doctype === 'Custom Field')
        return meta('Custom Field', [
          { fieldname: 'dt', fieldtype: 'Link' },
          { fieldname: 'label' },
        ]);
      if (doctype === 'Property Setter')
        return meta('Property Setter', [
          { fieldname: 'doctype_or_field' },
          { fieldname: 'doc_type' },
          { fieldname: 'field_name' },
          { fieldname: 'property' },
          { fieldname: 'property_type' },
          { fieldname: 'value' },
        ]);
      return meta(doctype, [{ fieldname: 'label' }]);
    }),
    getRecord: vi.fn(async ({ name }) => {
      const record = existing[name];
      if (!record) throw new RecordApiError({ code: 'not_found', message: 'yok', status: 404 });
      return { ...record };
    }),
    saveRecord: vi.fn(async (params: SaveRecordParams) => {
      saved.push(params);
      return { name: params.name ?? 'YENI', modified: '2026-11-28 10:00:00', ...params.data };
    }),
    searchLink: vi.fn(async () => []),
  };
  return { adapter, saved };
}

const SCOPE = { doctype: 'Örnek Kayıt' };

describe('sistem alanları', () => {
  it('Frappe sistem sütunları sistem alanıdır', () => {
    for (const fieldname of [
      'name',
      'owner',
      'creation',
      'modified',
      'modified_by',
      'docstatus',
      'idx',
    ]) {
      expect(isSystemField({ fieldname }, new Set()), fieldname).toBe(true);
    }
  });

  it('zorunlu standart alan sistem alanıdır, zorunlu özel alan değildir', () => {
    expect(isSystemField({ fieldname: 'title', reqd: true }, new Set())).toBe(true);
    expect(isSystemField({ fieldname: 'custom_ek', reqd: true }, new Set(['custom_ek']))).toBe(
      false,
    );
  });

  it('zorunlu olmayan standart alan değiştirilebilir', () => {
    expect(isSystemField({ fieldname: 'aciklama' }, new Set())).toBe(false);
  });

  it('özel alan sistem sütunu adını alamaz', async () => {
    const { adapter, saved } = fakeAdapter();
    const scoped = scopedCustomizationAdapter(adapter, SCOPE);
    await expect(
      scoped.saveRecord({
        doctype: 'Custom Field',
        data: { dt: SCOPE.doctype, label: 'Sahip', fieldname: 'owner', fieldtype: 'Data' },
      }),
    ).rejects.toThrow('Bu ad bir sistem alanına aittir.');
    await expect(
      scopedCustomizationAdapter(adapter, { ...SCOPE, locale: 'en' }).saveRecord({
        doctype: 'Custom Field',
        data: { dt: SCOPE.doctype, label: 'Owner', fieldname: 'OWNER', fieldtype: 'Data' },
      }),
    ).rejects.toThrow('This name belongs to a system field.');
    expect(saved).toEqual([]);
  });
});

describe('Property Setter genel REST ile yazılmaz (kabul ölçütü 1)', () => {
  it('bağdaştırıcı Property Setter kaydını sunucuya göndermez', async () => {
    const { adapter, saved } = fakeAdapter();
    const scoped = scopedCustomizationAdapter(adapter, SCOPE);
    await expect(
      scoped.saveRecord({
        doctype: 'Property Setter',
        data: { doc_type: SCOPE.doctype, field_name: 'aciklama', property: 'label', value: 'Not' },
      }),
    ).rejects.toBeInstanceOf(RecordApiError);
    await expect(
      scopedCustomizationAdapter(adapter, { ...SCOPE, locale: 'en' }).saveRecord({
        doctype: 'Property Setter',
        data: { doc_type: SCOPE.doctype, field_name: 'aciklama', property: 'label', value: 'Note' },
      }),
    ).rejects.toThrow('This change is only allowed through the customisation endpoints.');
    expect(saved).toEqual([]);
  });

  it('bağdaştırıcı Workspace kaydını da sunucuya göndermez', async () => {
    const { adapter, saved } = fakeAdapter();
    const scoped = scopedCustomizationAdapter(adapter, SCOPE);
    await expect(
      scoped.saveRecord({ doctype: 'Workspace', name: 'HR', data: { is_hidden: 1 } }),
    ).rejects.toBeInstanceOf(RecordApiError);
    expect(saved).toEqual([]);
  });
});

describe('alan ekleme', () => {
  it('Custom Field formunda belge türü seçili türe kilitlenir', async () => {
    const { adapter } = fakeAdapter();
    const scoped = scopedCustomizationAdapter(adapter, SCOPE);
    const result = await scoped.getDocTypeMeta({ doctype: 'Custom Field' });
    const dt = result.schema.fields.find((field) => field.fieldname === 'dt');
    expect(dt?.default).toBe(SCOPE.doctype);
    expect(dt?.read_only).toBe(true);
  });

  it('kayıt isteği başka belge türüne yazamaz', async () => {
    const { adapter, saved } = fakeAdapter();
    const scoped = scopedCustomizationAdapter(adapter, SCOPE);
    await scoped.saveRecord({
      doctype: 'Custom Field',
      data: { dt: 'User', label: 'Ek alan', fieldtype: 'Data' },
    });
    await scoped.saveRecord({
      doctype: 'Custom Field',
      name: 'Örnek Kayıt-custom_ek',
      data: { dt: 'User', label: 'Güncel etiket' },
    });
    expect(saved[0]?.data['dt']).toBe(SCOPE.doctype);
    expect(saved[1]?.data['dt']).toBe(SCOPE.doctype);
  });

  it('verilen alan adı custom_ önekini alır', async () => {
    const { adapter, saved } = fakeAdapter();
    const scoped = scopedCustomizationAdapter(adapter, SCOPE);
    await scoped.saveRecord({
      doctype: 'Custom Field',
      data: { label: 'Numara', fieldname: 'numara', fieldtype: 'Data' },
    });
    await scoped.saveRecord({
      doctype: 'Custom Field',
      data: { label: 'Kod', fieldname: 'custom_kod', fieldtype: 'Data' },
    });
    expect(saved.map((item) => item.data['fieldname'])).toEqual(['custom_numara', 'custom_kod']);
  });

  it('boş alan adı boş gider, adı sunucu kurar', async () => {
    const { adapter, saved } = fakeAdapter();
    const scoped = scopedCustomizationAdapter(adapter, SCOPE);
    await scoped.saveRecord({
      doctype: 'Custom Field',
      data: { label: 'Numara', fieldtype: 'Data' },
    });
    await scoped.saveRecord({
      doctype: 'Custom Field',
      data: { label: 'Kod', fieldname: 'custom_   ', fieldtype: 'Data' },
    });
    expect(saved[0]?.data['fieldname']).toBeUndefined();
    expect(saved[1]?.data['fieldname']).toBeUndefined();
  });
});

describe('alan satırları sunucunun kararını izler', () => {
  const target = meta('Örnek Kayıt', [
    { fieldname: 'title' },
    { fieldname: 'aciklama' },
    { fieldname: 'durum' },
    { fieldname: 'custom_numara' },
    { fieldname: 'yeni_alan' },
    { fieldname: 'bolum', fieldtype: 'Section Break' },
  ]);
  const state: FieldPropertyState = {
    fields: new Map([
      ['title', { system: true, hiddenLocked: true }],
      ['aciklama', { system: false, hiddenLocked: false }],
      ['durum', { system: false, hiddenLocked: true }],
      ['custom_numara', { system: false, hiddenLocked: false }],
    ]),
    properties: [{ fieldname: 'custom_numara', property: 'label', value: 'No', locked: true }],
  };
  const rows = fieldRows(target, new Set(['custom_numara']), state);
  const row = (fieldname: string) => rows.find((item) => item.fieldname === fieldname);

  it('sunucunun sistem dediği alan sistem alanıdır', () => {
    expect(row('title')).toMatchObject({ system: true, hiddenLocked: true, labelLocked: true });
  });

  it('sunucu gizliliği kilitlediyse yalnız ad değişir', () => {
    expect(row('durum')).toMatchObject({ system: false, hiddenLocked: true, labelLocked: false });
  });

  it('uygulamanın kurduğu kayıt değişmez', () => {
    expect(row('custom_numara')).toMatchObject({ labelLocked: true, hiddenLocked: false });
  });

  it('sunucunun listesinde olmayan alan değiştirilemez', () => {
    expect(row('yeni_alan')).toMatchObject({ system: true });
  });

  it('serbest alan değiştirilebilir, yerleşim satırı listede yoktur', () => {
    expect(row('aciklama')).toMatchObject({
      system: false,
      hiddenLocked: false,
      labelLocked: false,
    });
    expect(row('bolum')).toBeUndefined();
  });
});

describe('sayfa kapısı sunucunun verdiği izne bakar', () => {
  it('kapı Property Setter okuma iznine bakmaz', () => {
    expect([...CUSTOMIZATION_DOCTYPES].sort()).toEqual(['Custom Field', 'Workspace']);
  });

  it('yetkisi olmayan kullanıcı sayfayı açamaz', () => {
    expect(moduleAllowed(CUSTOMIZATION_PATH, new Set(['Leave Application']))).toBe(false);
    expect(moduleAllowed(CUSTOMIZATION_PATH, new Set(['Custom Field', 'Property Setter']))).toBe(
      false,
    );
  });

  it('Custom Field ve Workspace okuyabilen yönetici sayfayı açar', () => {
    expect(moduleAllowed(CUSTOMIZATION_PATH, new Set(['Custom Field', 'Workspace']))).toBe(true);
  });
});
