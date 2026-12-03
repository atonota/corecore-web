import { AbstractChatProvider, AbstractXRequestClass, useXChat } from '@ant-design/x-sdk';
import type { TransformMessage, XRequestOptions } from '@ant-design/x-sdk';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';

import type { GenUIAction, GenUIActionResult, GenUIDecisions } from '@/genui';

import { emptyAssistant, runAgent } from '../agent';
import type { AgentIntent, AgentTransport, ChatMessage, UserMessage } from '../agent';
import { acceptChunk, newIdempotencyKey } from './generation';
import type { Generation } from './generation';

interface AgentInput {
  message: ChatMessage;
  /** History sent with the request. The provider fills it from the chat store. */
  messages: ChatMessage[];
  intent?: AgentIntent;
  actionId?: string;
  /** The IDs carried by every part of this reply. */
  generation: Generation;
  controller: AbortController;
  idempotencyKey?: string;
}

/** User message shown for a regenerate request. Carries no approval data. */
export const REGENERATE_TEXT = 'Son yanıtı yeniden yaz.';
/** User message shown for a status query. Carries no approval data. */
export const STATUS_TEXT = 'İşlemin durumunu sor.';

/** Turns a user decision into a new message shown in the conversation (U4). */
export function actionToMessage(action: GenUIAction): UserMessage {
  switch (action.kind) {
    case 'ask':
      return { role: 'user', text: action.text };
    case 'confirm':
    case 'form':
      return {
        role: 'user',
        text:
          action.decision === 'approved'
            ? `Onaylıyorum: ${action.title}`
            : `Vazgeçiyorum: ${action.title}`,
        action,
      };
  }
}

/**
 * ID of the operation the message is tied to.
 * For an approval or form decision it is the block ID. For a status query it is the queried ID.
 * A question action has no ID.
 */
export function actionIdOf(message: ChatMessage | undefined): string | undefined {
  if (message?.role !== 'user') return undefined;
  if (message.statusOf) return message.statusOf;
  if (!message.action || message.action.kind === 'ask') return undefined;
  return message.action.blockId;
}

/** Collects approval and form decisions from the conversation history by block ID. */
export function decisionsOf(messages: readonly ChatMessage[]): GenUIDecisions {
  const decisions: Record<string, 'approved' | 'rejected'> = {};
  for (const message of messages) {
    if (message.role !== 'user' || !message.action || message.action.kind === 'ask') continue;
    decisions[message.action.blockId] = message.action.decision;
  }
  return decisions;
}

/** Strips approval data from messages sent as history. Approval goes only in its own request. */
function withoutAction(message: ChatMessage): ChatMessage {
  if (message.role !== 'user' || !message.action) return message;
  const { action: _action, ...rest } = message;
  return rest;
}

function isFinished(message: ChatMessage): boolean {
  return message.role === 'user' || message.phase !== 'waiting';
}

/** An approved confirmation or form decision is a business action. It carries its own idempotency key. */
function isApproval(message: UserMessage): boolean {
  return (
    (message.action?.kind === 'confirm' || message.action?.kind === 'form') &&
    message.action.decision === 'approved'
  );
}

interface StoredMessage {
  id: string | number;
  message: ChatMessage;
  status: string;
}

/**
 * Closes replies that are still loading or streaming as "stopped".
 * The blocks of a stopped reply are not shown (U5).
 */
function finalize<T extends StoredMessage>(list: readonly T[]): T[] {
  return list.map((item) => {
    if (item.status !== 'loading' && item.status !== 'updating') return item;
    const { message } = item;
    if (message.role !== 'assistant') return { ...item, status: 'success' };
    const open = message.phase === 'waiting' || message.phase === 'streaming';
    return {
      ...item,
      status: 'success',
      message: open ? { ...message, phase: 'cancelled', ui: [] } : message,
    };
  });
}

type RunRequest = (input: AgentInput, callbacks: RequestCallbacks) => void;

interface RequestCallbacks {
  onUpdate: (chunk: ChatMessage) => void;
  onSuccess: (chunks: ChatMessage[]) => void;
}

/**
 * Manual request for the x-sdk chat provider.
 * x-sdk 2 removed `useXAgent`. The provider calls `run` once for each `onRequest`.
 * The generation rules live in `useStudioChat`. This class only forwards the chunks.
 */
class StudioRequest extends AbstractXRequestClass<AgentInput, ChatMessage, ChatMessage> {
  readonly isTimeout = false;
  readonly isStreamTimeout = false;
  readonly manual = true;
  private requesting = false;
  private controller: AbortController | null = null;
  private runRequest: RunRequest | null = null;

  constructor() {
    // x-sdk needs a non-empty base URL. The transport owns the real address, so this is only a label.
    super('studio-transport', { manual: true });
  }

  /** `useStudioChat` attaches the runner after mount. Refs are read only when a request runs, never during render. */
  attach(runRequest: RunRequest): void {
    this.runRequest = runRequest;
  }

  get asyncHandler(): Promise<void> {
    return Promise.resolve();
  }

  get isRequesting(): boolean {
    return this.requesting;
  }

  run(input?: AgentInput): void {
    if (!input || !this.runRequest) return;
    const callbacks = this.options.callbacks;
    this.requesting = true;
    this.controller = input.controller;
    const headers = new Headers();
    this.runRequest(input, {
      onUpdate: (chunk) => callbacks?.onUpdate?.(chunk, headers),
      onSuccess: (chunks) => {
        this.requesting = false;
        callbacks?.onSuccess?.(chunks, headers);
      },
    });
  }

  abort(): void {
    this.requesting = false;
    this.controller?.abort();
  }
}

/** Chat provider: the user message is the local message, every chunk is a whole reply. */
class StudioProvider extends AbstractChatProvider<ChatMessage, AgentInput, ChatMessage> {
  transformParams(
    requestParams: Partial<AgentInput>,
    _options: XRequestOptions<AgentInput, ChatMessage, ChatMessage>,
  ): AgentInput {
    return { ...requestParams, messages: this.getMessages() } as AgentInput;
  }

  transformLocalMessage(requestParams: Partial<AgentInput>): ChatMessage {
    return requestParams.message as ChatMessage;
  }

  transformMessage({
    chunk,
    chunks,
    originMessage,
  }: TransformMessage<ChatMessage, ChatMessage>): ChatMessage {
    return chunk ?? chunks[chunks.length - 1] ?? originMessage ?? emptyAssistant();
  }
}

/**
 * Conversation state. A custom x-sdk provider runs the request, useXChat holds the messages.
 *
 * Streaming rules (AJA-1780):
 * - Every chunk carries the conversation, message and generation IDs.
 * - Only chunks of the active generation of the conversation on screen are written.
 * - Stop and conversation change end the generation at once. Late chunks are dropped.
 * - Only one request runs at a time. A second press of Send does not create a message.
 *
 * Approval rules (AX-6):
 * - Approval data is single-use. The same operation ID is not sent twice.
 * - An approved operation carries its own idempotency key (AJA-1749).
 * - Regenerate asks only for the reply text. It does not send approval data.
 * - If an approved request drops, a retry asks for the operation's status.
 */
export function useStudioChat(transport: AgentTransport, conversationId = 'default') {
  const active = useRef<{ generation: Generation; controller: AbortController } | null>(null);
  const conversation = useRef(conversationId);
  const counter = useRef(0);
  const usedActions = useRef(new Set<string>());
  const transportRef = useRef(transport);

  useLayoutEffect(() => {
    conversation.current = conversationId;
    transportRef.current = transport;
  }, [conversationId, transport]);

  const [request] = useState(() => new StudioRequest());
  const [provider] = useState(() => new StudioProvider({ request }));

  useLayoutEffect(() => {
    request.attach(
      (
        { message, messages, intent = 'message', actionId, generation, controller, idempotencyKey },
        { onUpdate, onSuccess },
      ) => {
        const current = () =>
          acceptChunk(generation, active.current?.generation ?? null, conversation.current);
        void runAgent({
          transport: transportRef.current,
          request: {
            intent,
            message: message as UserMessage,
            history: messages.filter((m) => m !== message && isFinished(m)).map(withoutAction),
            ...(actionId ? { actionId } : {}),
            ...(idempotencyKey ? { idempotencyKey } : {}),
          },
          signal: controller.signal,
          onUpdate: (update) => {
            if (current()) onUpdate(update);
          },
        }).then((final) => {
          // A generation that was stopped, or whose conversation changed, writes nothing. Not even its final state.
          if (!current()) return;
          active.current = null;
          onSuccess([final]);
        });
      },
    );
  }, [request]);

  // x-sdk 2 loads the store's first message list one tick after mount and then replaces the list.
  // The first list is the store's own content at that moment, so a message sent right after mount survives.
  const readStore = useRef<() => StoredMessage[]>(() => []);

  const { onRequest, messages, setMessages } = useXChat<
    ChatMessage,
    ChatMessage,
    AgentInput,
    ChatMessage
  >({
    provider,
    requestPlaceholder: () => emptyAssistant(),
    defaultMessages: async () => {
      await Promise.resolve();
      return readStore.current() as { id: string | number; message: ChatMessage }[];
    },
  });

  useLayoutEffect(() => {
    readStore.current = () => {
      let current: StoredMessage[] = [];
      setMessages((all) => (current = all));
      return current;
    };
  }, [setMessages]);

  const last = messages[messages.length - 1];
  const busy = last?.status === 'loading' || last?.status === 'updating';

  /** Opens a new generation. The previous generation must have ended. */
  const begin = useCallback((messageId?: string) => {
    counter.current += 1;
    const generation: Generation = {
      conversationId: conversation.current,
      messageId: messageId ?? `m${counter.current}`,
      generationId: `g${counter.current}`,
    };
    const controller = new AbortController();
    active.current = { generation, controller };
    return { generation, controller };
  }, []);

  /** Ends the active generation. Chunks that arrive later are dropped. */
  const end = useCallback((): boolean => {
    const running = active.current;
    if (!running) return false;
    active.current = null;
    running.controller.abort();
    return true;
  }, []);

  /** Sends the message. The result is passed to the block. */
  const send = useCallback(
    (message: UserMessage): GenUIActionResult => {
      // The active generation is a lock. It changes at once, without waiting for a render.
      // Two quick presses send once. Sending right after a stop is accepted.
      if (active.current) return 'busy';
      const actionId = actionIdOf(message);
      if (actionId) {
        if (usedActions.current.has(actionId)) return 'used';
        usedActions.current.add(actionId);
      }
      const { generation, controller } = begin();
      onRequest({
        message: { ...message, clientId: generation.messageId },
        intent: 'message',
        generation,
        controller,
        ...(isApproval(message) ? { idempotencyKey: newIdempotencyKey() } : {}),
      });
      return 'accepted';
    },
    [begin, onRequest],
  );

  /** Stops the reply. The reply stays on screen as "stopped". */
  const cancel = useCallback(() => {
    if (end()) setMessages((all) => finalize(all));
  }, [end, setMessages]);

  /**
   * Stops the reply before the conversation changes.
   * Returns the closed message list. The caller stores this list for this conversation.
   */
  const detach = useCallback(() => {
    end();
    let snapshot = finalize(messages);
    setMessages((all) => {
      snapshot = finalize(all);
      return snapshot;
    });
    return snapshot;
  }, [end, messages, setMessages]);

  /**
   * Asks for the reply again. Each regenerate opens a new generation.
   * - If the previous message is not an approval: removes the reply and question, asks again.
   * - If the previous message is an approval: the approval message stays. Approval is not resent.
   *   If the reply ended in an error, the operation's status is queried. Otherwise only text is requested.
   */
  const regenerate = useCallback(
    (assistantId: string | number) => {
      if (active.current) return;
      const index = messages.findIndex((m) => m.id === assistantId);
      const answer = messages[index];
      const prompt = messages[index - 1];
      if (index < 1 || !answer || prompt?.message.role !== 'user') return;

      const actionId = actionIdOf(prompt.message);
      if (actionId) {
        const failed = answer.message.role === 'assistant' && answer.message.phase === 'error';
        setMessages((all) => all.filter((m) => m.id !== assistantId));
        const { generation, controller } = begin();
        const message: UserMessage = failed
          ? { role: 'user', text: STATUS_TEXT, statusOf: actionId }
          : { role: 'user', text: REGENERATE_TEXT };
        onRequest({
          message: { ...message, clientId: generation.messageId },
          intent: failed ? 'status' : 'regenerate',
          ...(failed ? { actionId } : {}),
          generation,
          controller,
        });
        return;
      }

      const user = prompt.message;
      setMessages((all) => all.filter((m) => m.id !== assistantId && m.id !== prompt.id));
      const { generation, controller } = begin(user.clientId);
      onRequest({
        message: { ...user, clientId: generation.messageId },
        intent: 'regenerate',
        generation,
        controller,
      });
    },
    [begin, messages, onRequest, setMessages],
  );

  /** What the reply's retry button does: a status query or a retry. */
  const retryKind = useCallback(
    (assistantId: string | number): 'status' | 'retry' => {
      const index = messages.findIndex((m) => m.id === assistantId);
      return actionIdOf(messages[index - 1]?.message) ? 'status' : 'retry';
    },
    [messages],
  );

  return { messages, setMessages, send, cancel, detach, regenerate, retryKind, busy };
}
