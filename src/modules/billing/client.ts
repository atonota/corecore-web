// Lazy-loaded HTTP adapter for billing country formats, drafts and terms (CW-P17).
// All network calls go through the shared ApiClient (`requestDocument`) so CSRF, session expiry
// and site origin rules stay centralized.
import type { ApiClient } from '@/api';

import type { RequestOptions } from '../runtime';
import {
  parseCountryBillingFormat,
  type BillingClient,
  type SavedBilling,
  type TermsAcceptance,
  type TermsLocale,
  type TermsText,
} from './model';

const BILLING_METHOD = '/api/method/platform_core.api.billing';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function callMethod(
  api: ApiClient,
  method: 'GET' | 'POST',
  endpoint: string,
  options: RequestOptions,
  params?: { query?: Record<string, string>; body?: unknown },
): Promise<unknown> {
  const response = await api.requestDocument({
    method,
    path: `${BILLING_METHOD}.${endpoint}`,
    ...(params?.query ? { query: params.query } : {}),
    ...(params?.body !== undefined ? { body: params.body } : {}),
    ...(options.signal ? { signal: options.signal } : {}),
  });
  if (!response.ok) throw response.error;
  const payload = response.body;
  return isRecord(payload) && 'message' in payload ? payload['message'] : payload;
}

function parseSavedBilling(value: unknown): SavedBilling {
  if (!isRecord(value)) return { tax_id_check: null };
  const check = value['tax_id_check'];
  if (check === null || check === undefined) return { tax_id_check: null };
  if (
    !isRecord(check) ||
    (check['result'] !== 'valid' &&
      check['result'] !== 'invalid' &&
      check['result'] !== 'unavailable') ||
    typeof check['checked_at'] !== 'string'
  ) {
    throw new Error('invalid_response');
  }
  return {
    tax_id_check: {
      result: check['result'],
      checked_at: check['checked_at'],
      ...(typeof check['billing_country'] === 'string'
        ? { billing_country: check['billing_country'] }
        : {}),
    },
  };
}

function parseTermsText(value: unknown): TermsText {
  if (
    !isRecord(value) ||
    typeof value['terms_id'] !== 'string' ||
    typeof value['terms_version'] !== 'string' ||
    typeof value['jurisdiction'] !== 'string' ||
    typeof value['locale'] !== 'string' ||
    typeof value['document_type'] !== 'string' ||
    typeof value['text'] !== 'string' ||
    typeof value['text_sha256'] !== 'string'
  ) {
    throw new Error('invalid_response');
  }
  return {
    terms_id: value['terms_id'],
    terms_version: value['terms_version'],
    jurisdiction: value['jurisdiction'],
    locale: value['locale'] as TermsLocale,
    document_type: value['document_type'],
    text: value['text'],
    text_sha256: value['text_sha256'],
  };
}

function parseTermsAcceptance(value: unknown): TermsAcceptance {
  if (
    !isRecord(value) ||
    typeof value['acceptance_id'] !== 'string' ||
    typeof value['terms_id'] !== 'string' ||
    typeof value['terms_version'] !== 'string' ||
    typeof value['jurisdiction'] !== 'string' ||
    typeof value['shown_locale'] !== 'string' ||
    typeof value['text_sha256'] !== 'string' ||
    typeof value['user'] !== 'string' ||
    typeof value['accepted_at'] !== 'string'
  ) {
    throw new Error('invalid_response');
  }
  return {
    acceptance_id: value['acceptance_id'],
    terms_id: value['terms_id'],
    terms_version: value['terms_version'],
    jurisdiction: value['jurisdiction'],
    shown_locale: value['shown_locale'],
    text_sha256: value['text_sha256'],
    user: value['user'],
    accepted_at: value['accepted_at'],
  };
}

export function createBillingClient(api: ApiClient): BillingClient {
  return {
    async getCountryFormat(country, options) {
      const message = await callMethod(api, 'GET', 'get_address_format', options, {
        query: { billing_country: country },
      });
      return parseCountryBillingFormat(message);
    },
    async saveBillingDraft(input, options) {
      const message = await callMethod(api, 'POST', 'save_billing_draft', options, {
        body: input,
      });
      return parseSavedBilling(message);
    },
    async getTerms(termsId, query, options) {
      const message = await callMethod(api, 'GET', 'get_terms', options, {
        query: { terms_id: termsId, country: query.country, locale: query.locale },
      });
      return parseTermsText(message);
    },
    async acceptTerms(input, options) {
      const message = await callMethod(api, 'POST', 'accept_terms', options, {
        body: input,
      });
      return parseTermsAcceptance(message);
    },
  };
}
