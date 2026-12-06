import { describe, expect, it } from 'vitest';

import { toApiError } from './errors';
import { frappeErrorDetails, readServerMessages } from './frappe-errors';

/** Frappe API v1 writes `_server_messages` as a JSON list of JSON strings. */
function serverMessages(...messages: string[]): string {
  return JSON.stringify(messages.map((message) => JSON.stringify({ message, indicator: 'red' })));
}

function details(status: number, body: unknown) {
  return frappeErrorDetails(toApiError(status, body), body);
}

describe('Frappe hata eşlemesi (G-68)', () => {
  it('ValidationError alan hatası ekranına gider ve temiz iletiyi taşır', () => {
    const body = {
      exc_type: 'ValidationError',
      _server_messages: serverMessages('<b>Bitiş</b> tarihi başlangıçtan önce olamaz', 'a &lt; b'),
    };

    expect(details(417, body)).toEqual({
      screen: 'fields',
      messages: ['Bitiş tarihi başlangıçtan önce olamaz', 'a < b'],
      fields: [],
    });
  });

  it('MandatoryError eksik alan adlarını exception satırından okur', () => {
    const body = {
      exc_type: 'MandatoryError',
      exception: 'frappe.exceptions.MandatoryError: [ToDo, new-todo-1]: description, priority',
      _server_messages: serverMessages('Error: Value missing for ToDo: Description'),
    };

    const result = details(417, body);

    expect(result.screen).toBe('fields');
    expect(result.fields).toEqual(['description', 'priority']);
    expect(result.messages).toEqual(['Error: Value missing for ToDo: Description']);
  });

  it('API v2 hata listesindeki doğrulama iletisini okur', () => {
    const body = { errors: [{ type: 'LinkValidationError', message: '<p>Kayıt bulunamadı</p>' }] };

    expect(details(417, body)).toEqual({
      screen: 'fields',
      messages: ['Kayıt bulunamadı'],
      fields: [],
    });
  });

  it('PermissionError yetki ekranına gider ve sunucu iletisini taşımaz', () => {
    const body = { exc_type: 'PermissionError', _server_messages: serverMessages('Gizli ayrıntı') };

    expect(details(403, body)).toEqual({ screen: 'permission', messages: [], fields: [] });
  });

  it('CSRFTokenError yenileme ekranına gider', () => {
    expect(details(400, { exc_type: 'CSRFTokenError' })).toEqual({
      screen: 'refresh',
      messages: [],
      fields: [],
    });
  });

  it('oturum bitişi oturum ekranına gider', () => {
    expect(details(401, { exc_type: 'SessionExpired' }).screen).toBe('session');
  });

  it('bozuk _server_messages değerini yok sayar', () => {
    expect(readServerMessages({ _server_messages: '[not json' })).toEqual([]);
    expect(readServerMessages({ _server_messages: JSON.stringify(['{bozuk']) })).toEqual([]);
    expect(readServerMessages('metin')).toEqual([]);
  });

  it('doğrulama dışı 400 hatası genel ekrana gider', () => {
    expect(details(400, { exc_type: 'Exception' }).screen).toBe('other');
  });
});
