/** A location needs both coordinates. A missing one is never saved as 0. */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { LanguageProvider } from '@/app/locale';
import { countryRules } from '@/app/locale/country-formats';

import { RecordView } from '../RecordView';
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
const when = (name: string): FieldCondition => ({ field: name, op: 'truthy', scope: 'doc' });
const META = {
  schema: {
    name: 'Visit',
    module: 'Demo',
    sensitivity: 'standard',
    title_field: null,
    search_fields: '',
    sort_field: null,
    fields: [
      field('Show', 'Check'),
      field('Lock', 'Check'),
      field('Place', 'Geolocation', {
        depends_on: when('Show'),
        read_only_depends_on: when('Lock'),
      }),
    ],
  },
  child_tables: {},
  catalog_version: 2,
  meta_hash: 'aaaa',
  perm_version: 'bbbb',
  mobile_cache_allowed: false,
} as unknown as DocTypeMeta;
const point = (lng: number, lat: number) =>
  JSON.stringify({
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [lng, lat] } },
    ],
  });

async function open(place: string | null = null, locale: 'en' | 'tr' = 'en', country = true) {
  const stored = { name: 'K-1', modified: 'm', docstatus: 0, Show: 1, Lock: 0, Place: place };
  const saveRecord = vi.fn((params: { data: Record<string, unknown> }) =>
    Promise.resolve({ ...stored, ...params.data }),
  );
  const adapter = {
    getDocTypeMeta: () => Promise.resolve(META),
    getRecord: () => Promise.resolve(stored),
    saveRecord,
    searchLink: vi.fn(),
  } as unknown as RecordDataAdapter;
  render(
    <LanguageProvider
      initialLanguage={locale}
      initialFormatting={{
        country: countryRules(country ? { number_format: '#.###,##' } : undefined),
      }}
    >
      <RecordView doctype="Visit" name="K-1" locale={locale} adapter={adapter} />
    </LanguageProvider>,
  );
  await screen.findByRole('checkbox', { name: /Show/ });
  return { saveRecord, user: userEvent.setup() };
}
const coordinate = (name: RegExp) => screen.getByRole('spinbutton', { name });
const LAT = /Latitude|Enlem/;
const LNG = /Longitude|Boylam/;
const save = () => screen.getByRole('button', { name: /^(Save|Kaydet)/ });

describe('eksik koordinat', () => {
  it.each([
    ['en', LAT, LNG, 'Longitude is empty. Fill in both boxes or clear both.'],
    ['en', LNG, LAT, 'Latitude is empty. Fill in both boxes or clear both.'],
    ['tr', LAT, LNG, 'Boylam boş. İki kutuyu da doldurun ya da ikisini de boşaltın.'],
  ] as const)(
    '%s, yalnız %s yazılırsa kayıt durur ve ileti eksik alanı söyler',
    async (locale, typed, missing, message) => {
      const { saveRecord, user } = await open(null, locale);
      await user.type(coordinate(typed), '52,52');
      await user.tab();
      // The user may still go to the other box, so the message waits for the save.
      expect(coordinate(missing)).not.toHaveAttribute('aria-invalid', 'true');
      await user.click(save());
      expect(saveRecord).not.toHaveBeenCalled();
      expect(coordinate(missing)).toHaveFocus();
      expect(coordinate(missing)).toHaveAttribute('aria-invalid', 'true');
      expect(coordinate(missing)).toHaveAccessibleDescription(message);
      expect(coordinate(typed)).not.toHaveAttribute('aria-invalid', 'true');
      expect(coordinate(typed)).toHaveValue('52,5200');
    },
  );

  it('eksik koordinat yazılınca konum kaydedilir', async () => {
    const { saveRecord, user } = await open();
    await user.type(coordinate(LAT), '52,52');
    await user.click(save());
    await user.type(coordinate(LNG), '13,4');
    await user.click(save());
    await waitFor(() => expect(saveRecord).toHaveBeenCalledOnce());
    expect(saveRecord.mock.calls[0]?.[0].data).toEqual({ Place: point(13.4, 52.52) });
  });

  it('yazılan 0 geçerlidir', async () => {
    const { saveRecord, user } = await open();
    await user.type(coordinate(LAT), '0');
    await user.type(coordinate(LNG), '0');
    await user.click(save());
    await waitFor(() => expect(saveRecord).toHaveBeenCalledOnce());
    expect(saveRecord.mock.calls[0]?.[0].data).toEqual({ Place: point(0, 0) });
  });

  it('kayıtlı konumun bir kutusu boşalırsa kayıt durur, ikisi boşalırsa alan boş kaydedilir', async () => {
    const { saveRecord, user } = await open(point(13.4, 52.52));
    await user.clear(coordinate(LAT));
    await user.click(save());
    expect(saveRecord).not.toHaveBeenCalled();
    expect(coordinate(LAT)).toHaveAttribute('aria-invalid', 'true');
    expect(coordinate(LNG)).toHaveValue('13,4000');
    await user.clear(coordinate(LNG));
    await user.click(save());
    await waitFor(() => expect(saveRecord).toHaveBeenCalledOnce());
    expect(saveRecord.mock.calls[0]?.[0].data).toEqual({ Place: null });
  });

  it('ülke biçimi yokken de kayıt durur', async () => {
    const { saveRecord, user } = await open(null, 'en', false);
    await user.type(coordinate(LAT), '52.52');
    await user.click(save());
    expect(saveRecord).not.toHaveBeenCalled();
    expect(coordinate(LNG)).toHaveAttribute('aria-invalid', 'true');
  });

  it('bir koordinat anlaşılmıyorsa önce o söylenir', async () => {
    const { user } = await open();
    await user.type(coordinate(LAT), '91');
    await user.click(save());
    expect(coordinate(LAT)).toHaveAccessibleDescription('Latitude must be between -90 and 90.');
    expect(coordinate(LNG)).not.toHaveAttribute('aria-invalid', 'true');
  });

  it.each([
    [/Show/, 'Place is hidden'],
    [/Lock/, 'Place is locked'],
  ] as const)('%s ile kapanan alandaki yarım konum kaybolmaz', async (toggle, words) => {
    const { saveRecord, user } = await open();
    await user.type(coordinate(LAT), '52,52');
    await user.click(screen.getByRole('checkbox', { name: toggle }));
    await user.click(save());
    expect(saveRecord).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(
      `${words}, but it still contains the text “52,52”.`,
    );
    await user.click(screen.getByRole('checkbox', { name: toggle }));
    expect(coordinate(LAT)).toHaveValue('52,5200');
  });
});
