// Frappe error details for the screen (G-68).
//
// `toApiError` decides the error kind. This module tells the screen where the error goes:
// - ValidationError family → field errors in the form,
// - PermissionError → permission screen,
// - CSRFTokenError → token refresh (the client already retried once),
// - session end → sign-in.
// Only sanitised user messages and field names are carried. The raw body and the stack trace are not (SZ-8).
import type { ApiError } from './errors';

const HTML_ENTITY_MAP: Readonly<Record<string, string>> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&#x27;': "'",
  '&nbsp;': ' ',
};

/**
 * Strips actual HTML markup tags without eating mathematical '<' comparisons,
 * then decodes standard HTML entities safely (GV-2, Review 1 Minor 1).
 */
export function stripHtmlTagsSafe(input: string): string {
  const withoutTags = input.replace(/<\/?[a-zA-Z][a-zA-Z0-9-]*(?:\s+[^<>]*)?>/g, ' ');
  const decoded = withoutTags.replace(
    /&(?:amp|lt|gt|quot|nbsp|#39|#x27);/gi,
    (entity) => HTML_ENTITY_MAP[entity.toLowerCase()] ?? entity,
  );
  return decoded.replace(/\s+/g, ' ').trim();
}

/** Frappe exception types that mean "the input is wrong". Frappe 16 `frappe/exceptions.py`. */
export const VALIDATION_ERROR_TYPES: ReadonlySet<string> = new Set([
  'ValidationError',
  'MandatoryError',
  'LinkValidationError',
  'UniqueValidationError',
  'InvalidEmailAddressError',
  'InvalidPhoneNumberError',
  'CharacterLengthExceededError',
  'DataTooLongException',
  'NonNegativeError',
  'EmptyTableError',
  'InvalidDates',
]);

export type ErrorScreen = 'fields' | 'permission' | 'refresh' | 'session' | 'other';

export interface FrappeErrorDetails {
  screen: ErrorScreen;
  /** Sanitised user messages. Filled only for field errors. */
  messages: string[];
  /** Field names the server reported as missing. Filled only when the server sends them. */
  fields: string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function clean(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const text = stripHtmlTagsSafe(value);
  return text.length > 0 ? text : undefined;
}

/**
 * Reads the user messages from an error body.
 * API v1: `_server_messages` is a JSON list of JSON strings. Each holds `{ message }`.
 * API v2: `errors[].message`.
 * A malformed value is skipped. It is never shown as is.
 */
export function readServerMessages(body: unknown): string[] {
  if (!isRecord(body)) return [];
  const messages: string[] = [];
  const raw = body._server_messages;
  if (typeof raw === 'string') {
    const outer = parseJson(raw);
    if (Array.isArray(outer)) {
      for (const item of outer as unknown[]) {
        const inner = typeof item === 'string' ? parseJson(item) : undefined;
        const text = isRecord(inner) ? clean(inner.message) : undefined;
        if (text) messages.push(text);
      }
    }
  }
  if (Array.isArray(body.errors)) {
    for (const item of body.errors as unknown[]) {
      const text = isRecord(item) ? clean(item.message) : undefined;
      if (text) messages.push(text);
    }
  }
  return messages;
}

/**
 * Field names from a MandatoryError. Frappe raises it as `[DocType, name]: field_a, field_b`
 * (`frappe/model/document.py` `_validate_mandatory`). The `exception` line reaches the client only
 * when tracebacks are allowed, so the list is often empty. The screen then uses the messages.
 */
const MANDATORY_LINE = /MandatoryError: \[[^\]]*\]: ([a-z0-9_, ]+)$/;
const FIELD_NAME = /^[a-z][a-z0-9_]*$/;

function readMandatoryFields(body: unknown): string[] {
  if (!isRecord(body) || typeof body.exception !== 'string') return [];
  const match = MANDATORY_LINE.exec(body.exception.trim());
  if (!match?.[1]) return [];
  return match[1]
    .split(',')
    .map((name) => name.trim())
    .filter((name) => FIELD_NAME.test(name));
}

/** Tells the screen where an API error goes. */
export function frappeErrorDetails(error: ApiError, body: unknown): FrappeErrorDetails {
  const none = { messages: [], fields: [] };
  switch (error.kind) {
    case 'csrf':
      return { screen: 'refresh', ...none };
    case 'session_expired':
      return { screen: 'session', ...none };
    case 'forbidden':
      return { screen: 'permission', ...none };
    case 'invalid_request': {
      const validation =
        error.status === 417 ||
        (error.code !== undefined && VALIDATION_ERROR_TYPES.has(error.code));
      if (!validation) return { screen: 'other', ...none };
      return {
        screen: 'fields',
        messages: readServerMessages(body),
        fields: readMandatoryFields(body),
      };
    }
    default:
      return { screen: 'other', ...none };
  }
}
