// Data transfer client (G-97 part 3, AJA-2493).
//
// This file is not in the first load. The module client loads it only when the data transfer page opens.
// Requests go through the shared client's `requestDocument` method: site root, CSRF, timeout
// and session expiry are handled there (SZ-5). The server checks permission on every request.
//
// Frappe endpoints (Frappe 15 and 16):
// - `Data Import` document: import record, file, column mapping (`template_options`) and status.
// - `File` document: the file content is written as base64 in a JSON body (`decode: 1`).
// - `frappe.core.doctype.data_import.data_import.get_preview_from_template`: preview.
// - `frappe.core.doctype.data_import.data_import.form_start_import`: starts the import.
// - `frappe.core.doctype.data_import.data_import.get_import_logs`: row results.
// - `platform_core.api.privacy.request_personal_data`: KVKK personal data download request.
//   The body is empty. The server reads the user from the session. Frappe does not grant create
//   permission on this doctype to the `All` role, so the `/api/resource` path returns 403 (AJA-6468).
import type { ApiClient, DocTypeMeta } from '@/api';
import type { DataTransferClient, RequestOptions } from '../runtime';
import { importStatus, parseImportLogs, parsePreview, templateOptions } from './model';

export const DATA_IMPORT_DOCTYPE = 'Data Import';
export const PERSONAL_DATA_METHOD = '/api/method/platform_core.api.privacy.request_personal_data';
const METHOD = '/api/method/frappe.core.doctype.data_import.data_import';
/** Number of records read per request during export. It is the upper limit of the list endpoint (SZ-10). */
const PAGE = 100;
/** Maximum number of records in an export. For more, the screen says only the first records were downloaded. */
export const EXPORT_LIMIT = 5000;

const resource = (doctype: string, name?: string) =>
  `/api/resource/${encodeURIComponent(doctype)}${name === undefined ? '' : `/${encodeURIComponent(name)}`}`;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

async function call(
  api: ApiClient,
  request: Parameters<ApiClient['requestDocument']>[0],
): Promise<unknown> {
  const response = await api.requestDocument(request);
  if (!response.ok) throw response.error;
  const body = response.body;
  if (isRecord(body) && 'data' in body) return body.data;
  if (isRecord(body) && 'message' in body) return body.message;
  return body;
}

function nameOf(value: unknown): string {
  if (!isRecord(value) || typeof value.name !== 'string' || !value.name) {
    throw new Error('invalid_response');
  }
  return value.name;
}

async function base64(file: Blob): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

export function createDataTransferClient(api: ApiClient): DataTransferClient {
  return {
    async listDoctypes(purpose, options: RequestOptions) {
      const filters: [string, '=', number][] = [
        ['istable', '=', 0],
        ['issingle', '=', 0],
      ];
      if (purpose === 'import') filters.push(['allow_import', '=', 1]);
      const page = await api.listDocuments(
        'DocType',
        { fields: ['name'], filters, orderBy: 'name asc', limit: 100 },
        options,
      );
      return page.data
        .map((row) => row.name)
        .filter((name): name is string => typeof name === 'string');
    },

    async getMeta(doctype, options: RequestOptions): Promise<DocTypeMeta> {
      const result = await api.getDocType(doctype, undefined, options);
      if (result.status !== 'fresh' || result.meta.truncated) throw new Error('invalid_response');
      return result.meta;
    },

    async listRows(doctype, fields, options: RequestOptions) {
      const rows: Record<string, unknown>[] = [];
      let hasNext = true;
      while (hasNext && rows.length < EXPORT_LIMIT) {
        const page = await api.listDocuments(
          doctype,
          { fields, orderBy: 'name asc', start: rows.length, limit: PAGE },
          options,
        );
        rows.push(...page.data);
        hasNext = page.hasNextPage;
      }
      return {
        rows: rows.slice(0, EXPORT_LIMIT),
        truncated: hasNext || rows.length > EXPORT_LIMIT,
      };
    },

    async prepareImport(doctype, file, options: RequestOptions) {
      const { signal } = options;
      const name = nameOf(
        await call(api, {
          method: 'POST',
          path: resource(DATA_IMPORT_DOCTYPE),
          body: { reference_doctype: doctype, import_type: 'Insert New Records' },
          signal,
        }),
      );
      const saved = await call(api, {
        method: 'POST',
        path: resource('File'),
        body: {
          file_name: file.name,
          content: await base64(file),
          decode: 1,
          is_private: 1,
          attached_to_doctype: DATA_IMPORT_DOCTYPE,
          attached_to_name: name,
          attached_to_field: 'import_file',
        },
        signal,
      });
      if (!isRecord(saved) || typeof saved.file_url !== 'string')
        throw new Error('invalid_response');
      await call(api, {
        method: 'PUT',
        path: resource(DATA_IMPORT_DOCTYPE, name),
        body: { import_file: saved.file_url },
        signal,
      });
      const preview = parsePreview(
        await call(api, {
          method: 'POST',
          path: `${METHOD}.get_preview_from_template`,
          body: { data_import: name, import_file: saved.file_url },
          signal,
        }),
      );
      return { name, preview };
    },

    async startImport(name, map, options: RequestOptions) {
      await call(api, {
        method: 'PUT',
        path: resource(DATA_IMPORT_DOCTYPE, name),
        body: { template_options: templateOptions(map) },
        signal: options.signal,
      });
      await call(api, {
        method: 'POST',
        path: `${METHOD}.form_start_import`,
        body: { data_import: name },
        signal: options.signal,
      });
    },

    async importResult(name, options: RequestOptions) {
      const record = await call(api, {
        method: 'GET',
        path: resource(DATA_IMPORT_DOCTYPE, name),
        signal: options.signal,
      });
      if (!isRecord(record)) throw new Error('invalid_response');
      const logs = await call(api, {
        method: 'POST',
        path: `${METHOD}.get_import_logs`,
        body: { data_import: name },
        signal: options.signal,
      });
      return { status: importStatus(record.status), failures: parseImportLogs(logs) };
    },

    async requestPersonalData(options: RequestOptions) {
      return {
        name: nameOf(
          await call(api, {
            method: 'POST',
            path: PERSONAL_DATA_METHOD,
            body: {},
            signal: options.signal,
          }),
        ),
      };
    },
  };
}
