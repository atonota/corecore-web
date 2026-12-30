/**
 * Server client for in-context translation editing (CW-P21, backed by CC-P298 and CC-P304).
 *
 * Authorization is enforced by the server: `get_session` checks the signed-in user's effective
 * translator permission before returning drafts, and `save_draft` checks permission and sends
 * the CSRF token via the shared `requestDocument` client.
 */
import { ApiError, type ApiClient } from '@/api';

import type { MessageKey } from './en-GB';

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

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Keeps the server context note and the positive integer `max_length` of each key. */
function parseMetadata(raw: unknown): Record<string, ServerMessageMetadata> {
  const out: Record<string, ServerMessageMetadata> = {};
  for (const [key, value] of Object.entries(isRecord(raw) ? raw : {})) {
    if (!isRecord(value)) continue;
    const context = value['context'];
    const maxLength = value['max_length'];
    out[key] = {
      ...(typeof context === 'string' && context.trim() ? { context: context.trim() } : {}),
      ...(Number.isInteger(maxLength) && Number(maxLength) > 0
        ? { maxLength: Number(maxLength) }
        : {}),
    };
  }
  return out;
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
  const denied = { authorized: false, drafts: {}, metadata: {} };
  try {
    const response = await api.requestDocument({
      method: 'GET',
      path: TRANSLATION_SESSION_PATH,
      query: { language },
      ...(signal ? { signal } : {}),
    });
    const message = response.ok && isRecord(response.body) ? response.body['message'] : undefined;
    if (!isRecord(message) || message['authorized'] !== true) return denied;
    // `setTranslationDrafts` keeps only the non-empty string drafts.
    const drafts = message['drafts'];
    return {
      authorized: true,
      drafts: isRecord(drafts) ? (drafts as Record<string, string>) : {},
      metadata: parseMetadata(message['metadata']),
    };
  } catch {
    return denied;
  }
}

/** Sends a draft translation to the server (`status: "draft"`) and returns the stored text. */
export async function saveTranslationDraft(
  api: Pick<ApiClient, 'requestDocument'>,
  input: SaveTranslationDraftInput,
  signal?: AbortSignal,
): Promise<string> {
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
  const stored = message['translated_text'];
  return typeof stored === 'string' && stored.trim() !== '' ? stored : input.translatedText;
}
