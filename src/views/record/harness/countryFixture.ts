import type { DocField, DocTypeMeta, RecordDocument } from '../types';

/** Record with number, date and time fields: `?scenario=country&lang=en&formats=<json>`. */
const TEXT = {
  en: [
    'Amount',
    'Invoice date',
    'Meeting',
    'Start time',
    'Total',
    'Items',
    'Cost',
    'Due',
    'Price',
    'Currency',
    'Count',
    'Rate',
    'Place',
  ],
  tr: [
    'Tutar',
    'Fatura tarihi',
    'Toplantı',
    'Başlama saati',
    'Toplam',
    'Kalemler',
    'Ücret',
    'Vade',
    'Fiyat',
    'Para birimi',
    'Adet',
    'Oran',
    'Konum',
  ],
} as const;

export function countryMeta(language: keyof typeof TEXT): DocTypeMeta {
  const [
    amount,
    day,
    meeting,
    start,
    total,
    items,
    cost,
    due,
    price,
    currency,
    count,
    rate,
    place,
  ] = TEXT[language];
  const field = (
    fieldname: string,
    fieldtype: string,
    component: string,
    label: string,
  ): DocField => ({
    fieldname,
    fieldtype,
    component,
    label,
    read_only: fieldtype === 'Read Only',
    sensitivity: 'standard',
  });
  const base = {
    module: 'Demo',
    sensitivity: 'standard' as const,
    title_field: 'name',
    search_fields: 'name',
    sort_field: null,
  };
  return {
    schema: {
      ...base,
      name: 'Demo Invoice',
      fields: [
        { ...field('amount', 'Currency', 'currency', amount), options: 'currency' },
        { ...field('price', 'Currency', 'currency', price), non_negative: true },
        field('posting_date', 'Date', 'date', day),
        field('meeting', 'Datetime', 'datetime', meeting),
        field('start_time', 'Time', 'time', start),
        field('total', 'Read Only', 'read-only', total),
        { ...field('items', 'Table', 'table', items), options: 'Demo Item' },
        field('currency', 'Data', 'input', currency),
        field('count', 'Int', 'int', count),
        field('rate', 'Percent', 'percent', rate),
        field('place', 'Geolocation', 'geolocation', place),
      ],
    },
    child_tables: {
      'Demo Item': {
        ...base,
        name: 'Demo Item',
        fields: [
          {
            ...field('cost', 'Currency', 'currency', cost),
            options: 'currency',
            in_list_view: true,
          },
          { ...field('due', 'Date', 'date', due), in_list_view: true },
        ],
      },
    },
    catalog_version: 2,
    meta_hash: 'aaaa',
    perm_version: 'bbbb',
    mobile_cache_allowed: false,
  };
}

export const COUNTRY_RECORD: RecordDocument = {
  name: 'DEMO-0001',
  modified: '2026-11-22 09:00:00.000001',
  docstatus: 0,
  amount: 1234.5,
  price: 20,
  currency: 'EUR',
  count: 3,
  rate: 12.5,
  posting_date: '2026-11-12',
  meeting: '2026-11-12 14:30:00.000000',
  start_time: '14:30:00',
  total: 1234567.89,
  items: [{ name: 'ROW-01', cost: 250.75, due: '2026-12-01' }],
};
