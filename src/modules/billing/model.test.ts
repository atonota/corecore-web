// Pins the copy of the backend contract (AJA-1776) and the request shapes (AJA-1785).
import { describe, expect, it } from 'vitest';
import {
  ADDRESS_FORMATS,
  acceptanceInput,
  addressFormat,
  buildBillingInput,
  shownInOtherLanguage,
  textSha256,
  validateDraft,
} from './model';
import css from './billing.css?raw';

describe('billing model', () => {
  it('copies x-address-formats of billing_identity.schema.json', () => {
    expect(ADDRESS_FORMATS).toEqual({
      TR: {
        fields: ['line1', 'line2', 'district', 'province', 'postal_code'],
        required: ['line1', 'district', 'province'],
      },
      default: {
        fields: ['line1', 'line2', 'city', 'region', 'postal_code'],
        required: ['line1', 'city'],
      },
    });
    expect(addressFormat('ZZ')).toBe(ADDRESS_FORMATS.default);
  });

  it('accepts a one-part name and sends only the fields of the format', () => {
    const draft = {
      kind: 'person' as const,
      name: ' Madonna ',
      taxId: '',
      country: 'GB',
      address: { line1: '1 Example Street', city: 'London', province: 'left over' },
    };
    expect(validateDraft(draft)).toEqual({});
    const input = buildBillingInput(draft);
    expect(input.party).toEqual({ kind: 'person', name: 'Madonna', tax_id: null });
    expect(input.billing_address).not.toHaveProperty('province');
  });

  it('builds the acceptance from the shown text and the drawn digest', () => {
    expect(
      acceptanceInput(
        {
          terms_id: 'terms-of-use',
          terms_version: '2026-11-01',
          jurisdiction: 'TR',
          locale: 'tr',
          document_type: 'terms_of_use',
          text: 'y',
          text_sha256: 'server',
        },
        'drawn',
      ),
    ).toEqual({
      terms_id: 'terms-of-use',
      terms_version: '2026-11-01',
      jurisdiction: 'TR',
      shown_locale: 'tr',
      text_sha256: 'drawn',
    });
  });

  it('computes the SHA-256 of the UTF-8 bytes like the server', async () => {
    // An ASCII text and a two-byte UTF-8 letter, both as lowercase hex.
    expect(await textSha256('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(await textSha256('ş')).toBe(
      'ef6e788bf4e810d939be09c13bd226c4e98be8045356acfaf28db8bac285917b',
    );
  });

  it('a regional tag of the asked language is not another language', () => {
    expect(shownInOtherLanguage('de-DE', 'de')).toBe(false);
    expect(shownInOtherLanguage('fi-FI', 'en-GB')).toBe(true);
  });

  it('does not use overflow-wrap: anywhere', () => {
    expect(css).not.toMatch(/overflow-wrap:\s*anywhere|word-break:\s*break-all/);
  });
});
