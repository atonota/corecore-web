import { type ApiClient, ApiError, type DocumentRequest, type DocumentResponse } from '@/api';
import type { SchemaCache, SchemaScope } from '@/api/schema-cache';
import { stripHtmlTagsSafe } from '@/api/frappe-errors';

import { formatRecordMessage } from './messages';
import {
  SchemaValidationError,
  validateDocTypeMeta,
  validateLinkSearchResponse,
  validateRecordEnvelope,
} from './schema';
import type {
  DocTypeMeta,
  GetDocTypeMetaParams,
  GetRecordParams,
  LinkOption,
  LinkSearchParams,
  RecordDataAdapter,
  RecordDocument,
  RecordErrorCode,
  RecordLocale,
  RunDocActionParams,
  SaveRecordParams,
} from './types';

export class RecordApiError extends Error {
  public readonly code: RecordErrorCode;
  public readonly status: number | undefined;
  public readonly fieldErrors: Readonly<Record<string, string>> | undefined;
  /** Every sanitised server message of a validation error, in server order. */
  public readonly serverMessages: readonly string[] | undefined;
  /** Field names from a MandatoryError, when the server sends the exception line. */
  public readonly missingFields: readonly string[] | undefined;

  public constructor(options: {
    code: RecordErrorCode;
    message: string;
    status?: number | undefined;
    fieldErrors?: Readonly<Record<string, string>> | undefined;
    serverMessages?: readonly string[] | undefined;
    missingFields?: readonly string[] | undefined;
  }) {
    super(options.message);
    this.name = 'RecordApiError';
    this.code = options.code;
    this.status = options.status;
    this.fieldErrors = options.fieldErrors;
    this.serverMessages = options.serverMessages;
    this.missingFields = options.missingFields;
  }
}

/**
 * Record adapter options. Requests go through the session's shared API client (SZ-5).
 * Site root, cookie setting, CSRF store, timeout and session expiry live in the client.
 * The adapter builds no `fetch` layer of its own. It does not read the page `meta` tag (security
 * finding B3).
 */
export interface DocumentRecordAdapterConfig {
  /** `uploadFile` is optional. Without it the record adapter offers no file upload. */
  api: Pick<ApiClient, 'requestDocument'> & Partial<Pick<ApiClient, 'uploadFile'>>;
  locale?: RecordLocale | undefined;
  /**
   * Schema cache keyed by tenant, user and bootstrap `meta_hash` (G-63).
   * Used only together with `schemaScope`. Without them the adapter keeps its own in-memory map.
   */
  schemaCache?: SchemaCache<CachedSchema> | undefined;
  /**
   * Reads the current cache scope. If it returns `undefined` or fails, the schema is not cached.
   * Every schema read still revalidates with the ETag. `meta_hash` only decides which entry may be used.
   */
  schemaScope?: ((signal?: AbortSignal) => Promise<SchemaScope | undefined>) | undefined;
}

/** A cached schema and the ETag it came with. */
export interface CachedSchema {
  etag: string | undefined;
  meta: DocTypeMeta;
}

// The sanitiser lives in the shared API layer. It is re-exported here for existing callers.
export { stripHtmlTagsSafe };

function extractSafeServerMessage(body: Record<string, unknown>): string | undefined {
  const rawServerMessages = body['_server_messages'];
  if (typeof rawServerMessages === 'string' && rawServerMessages.length > 0) {
    try {
      const outer: unknown = JSON.parse(rawServerMessages);
      if (Array.isArray(outer) && outer.length > 0) {
        const first: unknown = outer[0];
        if (typeof first === 'string') {
          const parsedInner: unknown = JSON.parse(first);
          if (
            typeof parsedInner === 'object' &&
            parsedInner !== null &&
            typeof (parsedInner as Record<string, unknown>)['message'] === 'string'
          ) {
            const clean = stripHtmlTagsSafe(
              String((parsedInner as Record<string, unknown>)['message']),
            );
            if (clean.length > 0) {
              return clean;
            }
          }
        }
      }
    } catch {
      // Never expose malformed serialized server messages (SZ-8).
    }
  }

  const v2Errors = body['errors'];
  if (Array.isArray(v2Errors) && v2Errors.length > 0) {
    const firstErr: unknown = v2Errors[0];
    if (
      typeof firstErr === 'object' &&
      firstErr !== null &&
      typeof (firstErr as Record<string, unknown>)['message'] === 'string'
    ) {
      const clean = stripHtmlTagsSafe(String((firstErr as Record<string, unknown>)['message']));
      if (clean.length > 0) {
        return clean;
      }
    }
  }

  return undefined;
}

/** Returns every sanitised message from `_server_messages` and v2 `errors`. Malformed items are skipped. */
function extractAllServerMessages(body: Record<string, unknown>): string[] {
  const result: string[] = [];
  const raw = body['_server_messages'];
  if (typeof raw === 'string' && raw.length > 0) {
    try {
      const outer: unknown = JSON.parse(raw);
      if (Array.isArray(outer)) {
        for (const item of outer) {
          if (typeof item !== 'string') continue;
          try {
            const inner: unknown = JSON.parse(item);
            if (
              typeof inner === 'object' &&
              inner !== null &&
              typeof (inner as Record<string, unknown>)['message'] === 'string'
            ) {
              const clean = stripHtmlTagsSafe(
                String((inner as Record<string, unknown>)['message']),
              );
              if (clean.length > 0) result.push(clean);
            }
          } catch {
            // Skip one malformed message (SZ-8).
          }
        }
      }
    } catch {
      // Never expose malformed serialized server messages (SZ-8).
    }
  }
  const v2Errors = body['errors'];
  if (Array.isArray(v2Errors)) {
    for (const item of v2Errors) {
      if (
        typeof item === 'object' &&
        item !== null &&
        typeof (item as Record<string, unknown>)['message'] === 'string'
      ) {
        const clean = stripHtmlTagsSafe(String((item as Record<string, unknown>)['message']));
        if (clean.length > 0) result.push(clean);
      }
    }
  }
  return result;
}

const FIELDNAME_PATTERN = /^[a-z_][a-z0-9_]{0,139}$/;

/**
 * Frappe raises `MandatoryError("[doctype, name]: field_a, field_b")`. The line reaches the client
 * only when tracebacks are allowed. Only plain field names are kept.
 */
function extractMissingFields(body: Record<string, unknown>): string[] | undefined {
  const candidates: string[] = [];
  if (typeof body['exception'] === 'string') candidates.push(body['exception']);
  const v2Errors = body['errors'];
  if (Array.isArray(v2Errors)) {
    for (const item of v2Errors) {
      if (typeof item === 'object' && item !== null) {
        const text = (item as Record<string, unknown>)['exception'];
        if (typeof text === 'string') candidates.push(text);
      }
    }
  }
  for (const candidate of candidates) {
    const lines = candidate.trim().split('\n');
    const line = lines[lines.length - 1] ?? '';
    const match = /MandatoryError: \[[^\]]*\]: (.+)$/.exec(line);
    if (!match?.[1]) continue;
    const names = match[1]
      .split(',')
      .map((name) => name.trim())
      .filter((name) => FIELDNAME_PATTERN.test(name));
    if (names.length > 0) return names;
  }
  return undefined;
}

function extractExcType(body: Record<string, unknown>): string | undefined {
  if (typeof body['exc_type'] === 'string' && body['exc_type'].length > 0) {
    return body['exc_type'];
  }
  const v2Errors = body['errors'];
  if (Array.isArray(v2Errors) && v2Errors.length > 0) {
    const firstErr: unknown = v2Errors[0];
    if (
      typeof firstErr === 'object' &&
      firstErr !== null &&
      typeof (firstErr as Record<string, unknown>)['type'] === 'string'
    ) {
      return String((firstErr as Record<string, unknown>)['type']);
    }
  }
  return undefined;
}

interface JsonHttpResult {
  notModified: boolean;
  etag: string | undefined;
  body: unknown;
}

const VALIDATION_TYPES = new Set([
  'ValidationError',
  'MandatoryError',
  'LinkValidationError',
  'UniqueValidationError',
]);

function asRecord(body: unknown): Record<string, unknown> {
  return typeof body === 'object' && body !== null && !Array.isArray(body)
    ? (body as Record<string, unknown>)
    : {};
}

/** Maps the shared error type to the record view's error code. The server message is sanitised. */
function toRecordError(error: ApiError, rawBody: unknown, locale: RecordLocale): RecordApiError {
  const body = asRecord(rawBody);
  const excType = extractExcType(body);
  const safeMsg = extractSafeServerMessage(body);
  const status = error.status === 0 ? undefined : error.status;
  const make = (code: RecordErrorCode, message: string) =>
    new RecordApiError({ code, status, message });
  switch (error.kind) {
    case 'session_expired':
      return make('session_expired', formatRecordMessage(locale, 'unauthorizedSessionDescription'));
    case 'forbidden':
      return make('unauthorized', formatRecordMessage(locale, 'unauthorizedPermissionDescription'));
    case 'not_found':
      return make('not_found', formatRecordMessage(locale, 'emptyNotFoundDescription'));
    case 'conflict':
      return make('conflict', safeMsg ?? formatRecordMessage(locale, 'conflictDescription'));
    case 'rate_limited':
      return make('rate_limited', formatRecordMessage(locale, 'rateLimitedError'));
    case 'network':
    case 'timeout':
      return make('network', formatRecordMessage(locale, 'networkError'));
    case 'invalid_response':
      return make('invalid_response', formatRecordMessage(locale, 'invalidServerResponse'));
    case 'invalid_request':
      if (error.status === 417 || (excType !== undefined && VALIDATION_TYPES.has(excType))) {
        const serverMessages = extractAllServerMessages(body);
        return new RecordApiError({
          code: 'validation',
          status,
          message: safeMsg ?? formatRecordMessage(locale, 'validationServerError'),
          serverMessages: serverMessages.length > 0 ? serverMessages : undefined,
          missingFields: extractMissingFields(body),
        });
      }
      return make('server_error', formatRecordMessage(locale, 'errorDefaultDescription'));
    default:
      return make('server_error', formatRecordMessage(locale, 'errorDefaultDescription'));
  }
}

function hasFileUpload(
  api: DocumentRecordAdapterConfig['api'],
): api is Pick<ApiClient, 'requestDocument' | 'uploadFile'> {
  return typeof api.uploadFile === 'function';
}

export function createDocumentRecordAdapter(
  config: DocumentRecordAdapterConfig,
): RecordDataAdapter {
  const { api } = config;
  const locale: RecordLocale = config.locale ?? 'tr';
  const localCache = new Map<string, CachedSchema>();

  /** Returns the cache view for one read. Scope is read once, so get and set use the same scope. */
  async function schemaStore(signal?: AbortSignal): Promise<{
    get(key: string): CachedSchema | undefined;
    set(key: string, value: CachedSchema): void;
  }> {
    const { schemaCache, schemaScope } = config;
    if (!schemaCache || !schemaScope) {
      return { get: (key) => localCache.get(key), set: (key, value) => localCache.set(key, value) };
    }
    let scope: SchemaScope | undefined;
    try {
      scope = await schemaScope(signal);
    } catch {
      scope = undefined;
    }
    if (!scope) return { get: () => undefined, set: () => undefined };
    const current = scope;
    return {
      get: (key) => schemaCache.get(current, key),
      set: (key, value) => schemaCache.set(current, key, value),
    };
  }

  async function requestJsonWithMeta(
    path: string,
    init: {
      method?: DocumentRequest['method'];
      query?: Record<string, string>;
      body?: unknown;
      etag?: string | undefined;
      allow304?: boolean | undefined;
      externalSignal?: AbortSignal | undefined;
    },
  ): Promise<JsonHttpResult> {
    let result: DocumentResponse;
    try {
      result = await api.requestDocument({
        method: init.method ?? 'GET',
        path,
        ...(init.query ? { query: init.query } : {}),
        ...(init.body === undefined ? {} : { body: init.body }),
        etag: init.etag,
        signal: init.externalSignal,
      });
    } catch (err) {
      // A user abort is passed through as is. The screen does not treat an abort as an error.
      if (init.externalSignal?.aborted || !(err instanceof ApiError)) throw err;
      throw toRecordError(err, undefined, locale);
    }
    if (!result.ok) throw toRecordError(result.error, result.body, locale);
    if (result.status === 304) {
      if (init.allow304) return { notModified: true, etag: result.etag, body: undefined };
      throw new RecordApiError({
        code: 'invalid_response',
        status: 304,
        message: formatRecordMessage(locale, 'invalidServerResponse'),
      });
    }
    return { notModified: false, etag: result.etag, body: result.body };
  }

  function parseRecordResult(body: unknown): RecordDocument {
    try {
      return validateRecordEnvelope(body);
    } catch {
      throw new RecordApiError({
        code: 'invalid_response',
        message: formatRecordMessage(locale, 'invalidServerResponse'),
      });
    }
  }

  // The record may not be saved yet, so the file is not bound to a record here. The server
  // binds the file to the record when the record is saved with this address.
  const uploadFile: RecordDataAdapter['uploadFile'] = hasFileUpload(api)
    ? async (params) => {
        try {
          const uploaded = await api.uploadFile({ file: params.file });
          return uploaded.file_url;
        } catch (err) {
          if (!(err instanceof ApiError)) throw err;
          throw toRecordError(err, undefined, locale);
        }
      }
    : undefined;

  async function changeStatus(
    doctype: string,
    name: string,
    modified: string | undefined,
    docstatus: 1 | 2,
    signal: AbortSignal | undefined,
  ): Promise<RecordDocument> {
    if (!modified?.trim()) {
      throw new RecordApiError({
        code: 'validation',
        message: formatRecordMessage(locale, 'missingVersionError'),
      });
    }
    const result = await requestJsonWithMeta(
      `/api/resource/${encodeURIComponent(doctype)}/${encodeURIComponent(name)}`,
      { method: 'PUT', body: { docstatus, modified }, externalSignal: signal },
    );
    return parseRecordResult(result.body);
  }

  return {
    uploadFile,
    async getDocTypeMeta(params: GetDocTypeMetaParams): Promise<DocTypeMeta> {
      const cacheKey = `${params.doctype}::${params.language ?? ''}`;
      const metaCache = await schemaStore(params.signal);
      const cached = metaCache.get(cacheKey);
      const query: Record<string, string> = { doctype: params.doctype, surface: 'web' };
      if (params.language) {
        query['_lang'] = params.language;
      }
      const metaPath = '/api/method/platform_core.api.meta.get_doctype';

      const effectiveEtag = params.etag ?? cached?.etag;
      const etag = effectiveEtag && cached ? effectiveEtag : params.etag;

      const result = await requestJsonWithMeta(metaPath, {
        method: 'GET',
        query,
        etag,
        allow304: true,
        externalSignal: params.signal,
      });

      if (result.notModified) {
        if (cached) {
          return cached.meta;
        }
        // If caller passed an uncached ETag and received 304, re-fetch unconditionally without If-None-Match.
        const freshFallback = await requestJsonWithMeta(metaPath, {
          method: 'GET',
          query,
          externalSignal: params.signal,
        });
        const validatedFallback = validateDocTypeMeta(freshFallback.body);
        metaCache.set(cacheKey, { etag: freshFallback.etag, meta: validatedFallback });
        return validatedFallback;
      }

      try {
        const validated = validateDocTypeMeta(result.body);
        metaCache.set(cacheKey, { etag: result.etag, meta: validated });
        return validated;
      } catch (err) {
        if (err instanceof SchemaValidationError) {
          throw new RecordApiError({
            code: 'invalid_response',
            message: formatRecordMessage(locale, 'invalidServerResponse'),
          });
        }
        throw err;
      }
    },

    async getRecord(params: GetRecordParams): Promise<RecordDocument> {
      const encodedDoctype = encodeURIComponent(params.doctype);
      const encodedName = encodeURIComponent(params.name);
      const result = await requestJsonWithMeta(`/api/resource/${encodedDoctype}/${encodedName}`, {
        method: 'GET',
        externalSignal: params.signal,
      });
      try {
        return validateRecordEnvelope(result.body);
      } catch (err) {
        if (err instanceof SchemaValidationError) {
          throw new RecordApiError({
            code: 'invalid_response',
            message: formatRecordMessage(locale, 'invalidServerResponse'),
          });
        }
        throw err;
      }
    },

    async saveRecord(params: SaveRecordParams): Promise<RecordDocument> {
      const encodedDoctype = encodeURIComponent(params.doctype);
      if (params.name) {
        if (!params.modified || params.modified.trim().length === 0) {
          throw new RecordApiError({
            code: 'validation',
            message: formatRecordMessage(locale, 'missingVersionError'),
          });
        }
        const encodedName = encodeURIComponent(params.name);
        const payload: Record<string, unknown> = {
          ...params.data,
          modified: params.modified,
        };
        const result = await requestJsonWithMeta(`/api/resource/${encodedDoctype}/${encodedName}`, {
          method: 'PUT',
          body: payload,
          externalSignal: params.signal,
        });
        try {
          return validateRecordEnvelope(result.body);
        } catch {
          throw new RecordApiError({
            code: 'invalid_response',
            message: formatRecordMessage(locale, 'invalidServerResponse'),
          });
        }
      }

      const result = await requestJsonWithMeta(`/api/resource/${encodedDoctype}`, {
        method: 'POST',
        body: params.data,
        externalSignal: params.signal,
      });
      try {
        return validateRecordEnvelope(result.body);
      } catch {
        throw new RecordApiError({
          code: 'invalid_response',
          message: formatRecordMessage(locale, 'invalidServerResponse'),
        });
      }
    },

    async searchLink(params: LinkSearchParams): Promise<readonly LinkOption[]> {
      const query: Record<string, string> = {
        doctype: params.doctype,
        txt: params.txt,
        page_length: String(params.pageLength ?? 10),
      };
      if (params.referenceDoctype) {
        query['reference_doctype'] = params.referenceDoctype;
      }
      if (params.linkFieldname) {
        query['link_fieldname'] = params.linkFieldname;
      }
      if (params.filters) {
        query['filters'] = JSON.stringify(params.filters);
      }

      const result = await requestJsonWithMeta('/api/method/frappe.desk.search.search_link', {
        method: 'GET',
        query,
        externalSignal: params.signal,
      });
      try {
        return validateLinkSearchResponse(result.body);
      } catch {
        throw new RecordApiError({
          code: 'invalid_response',
          message: formatRecordMessage(locale, 'invalidServerResponse'),
        });
      }
    },

    // The status change goes through the usual record address. The server checks the submit or
    // cancel permission for it and rejects an old `modified` value (SZ-11).
    submitRecord: (params) =>
      changeStatus(params.doctype, params.record.name, params.record.modified, 1, params.signal),

    cancelRecord: (params) =>
      changeStatus(params.doctype, params.record.name, params.record.modified, 2, params.signal),

    async runDocAction(params: RunDocActionParams): Promise<RecordDocument | undefined> {
      const encodedDoctype = encodeURIComponent(params.doctype);
      const encodedName = encodeURIComponent(params.name);
      const encodedAction = encodeURIComponent(params.action);
      const result = await requestJsonWithMeta(
        `/api/v2/document/${encodedDoctype}/${encodedName}/method/${encodedAction}/`,
        {
          method: 'POST',
          body: { modified: params.modified },
          externalSignal: params.signal,
        },
      );
      const raw = result.body;
      if (typeof raw === 'object' && raw !== null && ('data' in raw || 'message' in raw)) {
        try {
          return validateRecordEnvelope(raw);
        } catch {
          return undefined;
        }
      }
      return undefined;
    },
  };
}
