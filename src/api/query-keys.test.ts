import { describe, expect, it } from 'vitest';

import { frappeKeys, keysToInvalidate } from './query-keys';

describe('sorgu anahtarı sözleşmesi (G-68)', () => {
  it('kayıt, liste ve sayım anahtarları sabit biçimdedir', () => {
    expect(frappeKeys.doc('ToDo', 'TD-1')).toEqual(['frappe', 'site', 'doc', 'ToDo', 'TD-1']);
    expect(frappeKeys.list('ToDo', { limit: 20 })).toEqual([
      'frappe',
      'site',
      'list',
      'ToDo',
      { limit: 20 },
    ]);
    expect(frappeKeys.count('ToDo', { status: 'Open' })).toEqual([
      'frappe',
      'site',
      'count',
      'ToDo',
      { status: 'Open' },
    ]);
    expect(frappeKeys.method('frappe.ping', {})).toEqual([
      'frappe',
      'site',
      'method',
      'frappe.ping',
      {},
    ]);
  });

  it('Press için ayrı kapsam kullanır', () => {
    expect(frappeKeys.doc('Site', 's1', 'press')).toEqual(['frappe', 'press', 'doc', 'Site', 's1']);
  });

  it('doc_update kaydı, listeyi ve sayımı geçersiz kılar', () => {
    expect(keysToInvalidate({ event: 'doc_update', doctype: 'ToDo', name: 'TD-1' })).toEqual([
      ['frappe', 'site', 'doc', 'ToDo', 'TD-1'],
      ['frappe', 'site', 'list', 'ToDo'],
      ['frappe', 'site', 'count', 'ToDo'],
    ]);
  });

  it('list_update yalnız listeyi ve sayımı geçersiz kılar', () => {
    expect(keysToInvalidate({ event: 'list_update', doctype: 'ToDo' })).toEqual([
      ['frappe', 'site', 'list', 'ToDo'],
      ['frappe', 'site', 'count', 'ToDo'],
    ]);
  });
});
