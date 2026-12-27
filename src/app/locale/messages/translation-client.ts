/**
 * Server client for in-context translation editing (CW-P21, backed by CC-P298 and CC-P304).
 *
 * Authorization is enforced by the server: `get_session` checks the signed-in user's effective
 * translator permission before returning drafts, and `save_draft` checks permission and sends
 * the CSRF token via the shared `requestDocument` client.
 */
import { ApiError, type ApiClient } from '@/api';

import type { MessageKey } from './en-GB';
import type { MessageMetadata } from './metadata';

export const TRANSLATION_SESSION_PATH = '/api/method/platform_core.api.translation.get_session';
export const TRANSLATION_SAVE_DRAFT_PATH = '/api/method/platform_core.api.translation.save_draft';

export interface ServerMessageMetadata {
  readonly context?: string;
  readonly maxLength?: number;
}

export interface TranslationSession {
  readonly authorized: boolean;
  readonly drafts: Readonly<Record<string, string>>;
  readonly metadata: Readonly<Record<string, ServerMessageMetadata>>;
}

export interface SaveTranslationDraftInput {
  readonly key: MessageKey;
  readonly language: string;
  readonly sourceText: string;
  readonly translatedText: string;
  readonly context: string;
  readonly maxLength: number;
}

export interface SavedTranslationDraft {
  readonly key: string;
  readonly language: string;
  readonly sourceText: string;
  readonly translatedText: string;
  readonly status: 'draft';
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function parseDrafts(raw: unknown): Record<string, string> {
  if (!isRecord(raw)) return {};
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === 'string' && value.trim() !== '') out[key] = value;
  }
  return out;
}

function parseMetadata(raw: unknown): Record<string, ServerMessageMetadata> {
  if (!isRecord(raw)) return {};
  const out: Record<string, ServerMessageMetadata> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!isRecord(value)) continue;
    const context = typeof value['context'] === 'string' ? value['context'].trim() : undefined;
    const maxRaw = value['max_length'] ?? value['maxLength'];
    const maxLength =
      typeof maxRaw === 'number' && Number.isInteger(maxRaw) && maxRaw > 0 ? maxRaw : undefined;
    if (context || maxLength !== undefined) {
      out[key] = {
        ...(context ? { context } : {}),
        ...(maxLength !== undefined ? { maxLength } : {}),
      };
    }
  }
  return out;
}

/** Merges optional server metadata overrides on top of the local catalogue metadata entry. */
export function resolveEntryMetadata(
  base: MessageMetadata,
  override: ServerMessageMetadata | undefined,
): MessageMetadata {
  if (!override) return base;
  return {
    context: override.context || base.context,
    maxLength: override.maxLength ?? base.maxLength,
  };
}

/**
 * Verifies translator permission on the server and loads existing draft translations for `language`.
 * Fails closed: any refusal (`403`, `401`) or transport failure keeps translator mode off.
 */
export async function loadTranslationSession(
  api: Pick<ApiClient, 'requestDocument'>,
  language: string,
  signal?: AbortSignal,
): Promise<TranslationSession> {
  try {
    const response = await api.requestDocument({
      method: 'GET',
      path: TRANSLATION_SESSION_PATH,
      query: { language },
      ...(signal ? { signal } : {}),
    });
    if (!response.ok) return { authorized: false, drafts: {}, metadata: {} };
    const message = isRecord(response.body) ? response.body['message'] : undefined;
    if (!isRecord(message) || message['authorized'] === false) {
      return { authorized: false, drafts: {}, metadata: {} };
    }
    return {
      authorized: true,
      drafts: parseDrafts(message['drafts']),
      metadata: parseMetadata(message['metadata']),
    };
  } catch {
    return { authorized: false, drafts: {}, metadata: {} };
  }
}

/** Sends a draft translation to the server (`status: "draft"`). */
export async function saveTranslationDraft(
  api: Pick<ApiClient, 'requestDocument'>,
  input: SaveTranslationDraftInput,
  signal?: AbortSignal,
): Promise<SavedTranslationDraft> {
  const response = await api.requestDocument({
    method: 'POST',
    path: TRANSLATION_SAVE_DRAFT_PATH,
    body: {
      key: input.key,
      language: input.language,
      source_text: input.sourceText,
      translated_text: input.translatedText,
      status: 'draft',
      context: input.context,
      max_length: input.maxLength,
    },
    ...(signal ? { signal } : {}),
  });
  if (!response.ok) throw response.error;
  const message = isRecord(response.body) ? response.body['message'] : undefined;
  if (!isRecord(message)) {
    throw new ApiError({ kind: 'invalid_response', status: response.status });
  }
  const translatedText =
    typeof message['translated_text'] === 'string' && message['translated_text'].trim() !== ''
      ? message['translated_text']
      : input.translatedText;
  return {
    key: typeof message['key'] === 'string' ? message['key'] : input.key,
    language: typeof message['language'] === 'string' ? message['language'] : input.language,
    sourceText:
      typeof message['source_text'] === 'string' ? message['source_text'] : input.sourceText,
    translatedText,
    status: 'draft',
  };
}
