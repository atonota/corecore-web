// Pins the server-driven billing format parser, validation rules and request shapes (AJA-1785, CW-P17).
import { describe, expect, it } from 'vitest';

import css from './billing.css?raw';
import { serverCountryFormat } from './demo/fake-billing-server';
import {
  BILLING_COUNTRIES,
  FIELD_ERRORS,
  acceptanceInput,
  buildBillingInput,
  parseCountryBillingFormat,
  validateDraft,
  validatePostalCode,
  validateTaxId,
} from './model';

describe('billing model', () => {
  it('parses the server country format without copying address formats in product code', () => {
    expect(BILLING_COUNTRIES).toHaveLength(13);
    const parsed = parseCountryBillingFormat({
      billing_country: 'US',
      format_key: 'US',
      fields: ['line1', 'line2', 'city', 'region', 'postal_code'],
      required: ['line1', 'city', 'region', 'postal_code'],
      postal_code_pattern: '^[0-9]{5}(?:[ -][0-9]{4})?$',
      postal_code_kind: 'zip',
      region_kind: 'state',
      subdivisions: [{ code: 'CA', name: 'California' }],
      tax_id_rule: { kind: 'ein', pattern: '^[0-9]{2}-?[0-9]{7}$' },
    });
    expect(parsed.postal_code_kind).toBe('zip');
    expect(parsed.region_kind).toBe('state');
    expect(parsed.subdivisions).toEqual([{ code: 'CA', name: 'California' }]);
  });

  it('accepts a one-part name and sends only the fields of the server format', () => {
    const gbFormat = serverCountryFormat('GB');
    const draft = {
      kind: 'person' as const,
      name: ' Madonna ',
      taxId: '',
      country: 'GB',
      address: {
        line1: '1 Example Street',
        city: 'London',
        postal_code: 'SW1A 1AA',
        province: 'left over',
      },
    };
    expect(validateDraft(draft, gbFormat)).toEqual({});
    const input = buildBillingInput(draft, gbFormat);
    expect(input.party).toEqual({ kind: 'person', name: 'Madonna', tax_id: null });
    expect(input.billing_address).not.toHaveProperty('province');
  });

  it('validates postal codes and tax numbers against the server country rules', () => {
    const caFormat = serverCountryFormat('CA');
    expect(validatePostalCode('K1A 0B1', caFormat)).toBeUndefined();
    expect(validatePostalCode('12345', caFormat)).toBe(FIELD_ERRORS.postal_code_invalid);

    const chFormat = serverCountryFormat('CH');
    expect(validateTaxId('CHE-116.281.710', chFormat)).toBeUndefined();
    expect(validateTaxId('CHE-123', chFormat)).toBe(FIELD_ERRORS.tax_id_invalid);
  });

  it('builds the acceptance from the shown text', () => {
    expect(
      acceptanceInput({
        terms_id: 'terms-of-use',
        terms_version: '2026-11-01',
        locale: 'tr',
        title: 'x',
        body: 'y',
      }),
    ).toEqual({ terms_id: 'terms-of-use', terms_version: '2026-11-01', shown_locale: 'tr' });
  });

  it('does not use overflow-wrap: anywhere', () => {
    expect(css).not.toMatch(/overflow-wrap:\s*anywhere|word-break:\s*break-all/);
  });
});
