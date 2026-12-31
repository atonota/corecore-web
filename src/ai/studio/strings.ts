import { translate, useLanguage, type AppLanguage, type MessageKey } from '@/app/locale';

import type { AgentMode, FlowStep } from '../agent';

/**
 * AI Studio texts in every UI language (AJA-1784, CW-P27).
 * Visible labels, screen reader names and announcements come from the same table.
 * So the studio speaks one language, the same one as `antd` and `XProvider`.
 * The texts live in the shared message catalogue (`src/app/locale/messages/`).
 * This file only maps each field to its catalogue key, so the pseudo locale reaches every text.
 */
export interface StudioStrings {
  /** Page heading. */
  title: string;
  newConversation: string;
  /** Name of a chat without a question. The button that makes a chat has another name. */
  emptyConversation: string;
  today: string;
  conversations: string;
  /** Name of the menu button on each conversation. */
  conversationActions: string;
  deleteConversation: string;
  openConversations: string;
  openWorkspace: string;
  workspace: string;
  copied: string;
  copyFailed: string;
  copy: string;
  regenerate: string;
  like: string;
  dislike: string;
  placeholder: string;
  messageBox: string;
  attachFile: string;
  stop: string;
  speech: string;
  send: string;
  fileNames: string;
  fileNameOnly: string;
  dropTitle: string;
  dropDescription: string;
  welcomeTitle: string;
  welcomeDescription: string;
  promptsTitle: string;
  hint: string;
  /** Live region texts. Each state is announced once. */
  announce: { preparing: string; done: string; cancelled: string; error: string };
  mode: string;
  modes: Record<AgentMode, string>;
  steps: Record<FlowStep, string>;
  stepStates: { done: string; current: string; waiting: string; absent: string };
  stepSummary: (at: number, total: number, step: string) => string;
  flowSteps: string;
  answerStopped: string;
  /** Client-side reply failures. A server error with its own text shows that text. */
  errors: { dropped: string; timeout: string; unreachable: string; server: string };
  /** Name of the mock server source (AX-7). */
  mockSource: string;
  /** Note on the mock server's sample tool events (AX-7). */
  simulatedTools: string;
  /** User message shown for a regenerate request. */
  regenerateRequest: string;
  /** User message shown for a status query. */
  statusRequest: string;
  /** User message for an approval decision. */
  approve: (title: string) => string;
  /** User message for a declined decision. */
  reject: (title: string) => string;
  /** Label under every AI reply (AI transparency rule). */
  aiGenerated: string;
  /** Name of the scrollable code box in a reply. */
  codeBlock: string;
  answerFailed: string;
  statusRetryNote: string;
  askStatus: string;
  retry: string;
  toolEvents: string;
  noToolEvents: string;
  conversationFiles: string;
  noFiles: string;
  security: string;
  source: string;
  modeFact: string;
  trial: string;
  live: string;
  actions: string;
  noActionWithoutApproval: string;
  prompts: {
    report: string;
    reportWeek: string;
    reportMonth: string;
    orders: string;
    ordersLate: string;
    ordersRule: string;
  };
  slash: { report: string; orders: string; automation: string };
}

const k = (key: MessageKey) => key;

/** Fields that take values. They are built separately in `studioStrings`. */
type ValueFields = 'stepSummary' | 'approve' | 'reject';

type Keys<T> = {
  [P in keyof T]: T[P] extends string ? MessageKey : T[P] extends object ? Keys<T[P]> : never;
};

/** Catalogue key of each text. Fields that take values are built separately. */
const KEYS: Keys<Omit<StudioStrings, ValueFields>> = {
  title: k('aiStudio.title'),
  newConversation: k('aiStudio.conversation.new'),
  emptyConversation: k('aiStudio.conversation.empty'),
  today: k('aiStudio.conversation.today'),
  conversations: k('aiStudio.conversation.list'),
  conversationActions: k('aiStudio.conversation.actions'),
  deleteConversation: k('aiStudio.conversation.delete'),
  openConversations: k('aiStudio.conversation.open'),
  openWorkspace: k('aiStudio.workspace.open'),
  workspace: k('aiStudio.workspace.title'),
  copied: k('aiStudio.answer.copy.status.done'),
  copyFailed: k('aiStudio.answer.copy.status.failed'),
  copy: k('aiStudio.answer.copy.action'),
  regenerate: k('aiStudio.answer.regenerate'),
  like: k('aiStudio.answer.like'),
  dislike: k('aiStudio.answer.dislike'),
  placeholder: k('aiStudio.sender.placeholder'),
  messageBox: k('aiStudio.sender.messageBox'),
  attachFile: k('aiStudio.sender.attachFile'),
  stop: k('aiStudio.sender.stop'),
  speech: k('aiStudio.sender.speech'),
  send: k('aiStudio.sender.send'),
  fileNames: k('aiStudio.sender.fileNames'),
  fileNameOnly: k('aiStudio.sender.fileNameOnly'),
  dropTitle: k('aiStudio.sender.dropTitle'),
  dropDescription: k('aiStudio.sender.dropDescription'),
  welcomeTitle: k('aiStudio.welcome.title'),
  welcomeDescription: k('aiStudio.welcome.description'),
  promptsTitle: k('aiStudio.welcome.promptsTitle'),
  hint: k('aiStudio.sender.hint'),
  announce: {
    preparing: k('aiStudio.announce.preparing'),
    done: k('aiStudio.announce.done'),
    cancelled: k('aiStudio.announce.cancelled'),
    error: k('aiStudio.announce.error'),
  },
  mode: k('aiStudio.mode.label'),
  modes: {
    ask: k('aiStudio.mode.ask'),
    search: k('aiStudio.mode.search'),
    draft: k('aiStudio.mode.draft'),
    act: k('aiStudio.mode.act'),
  },
  steps: {
    intent: k('aiStudio.step.intent'),
    plan: k('aiStudio.step.plan'),
    preview: k('aiStudio.step.preview'),
    approval: k('aiStudio.step.approval'),
    apply: k('aiStudio.step.apply'),
    undo: k('aiStudio.step.undo'),
  },
  stepStates: {
    done: k('aiStudio.stepState.done'),
    current: k('aiStudio.stepState.current'),
    waiting: k('aiStudio.stepState.waiting'),
    absent: k('aiStudio.stepState.absent'),
  },
  flowSteps: k('aiStudio.flow.label'),
  answerStopped: k('aiStudio.answer.stopped'),
  errors: {
    dropped: k('aiStudio.error.dropped'),
    timeout: k('aiStudio.error.timeout'),
    unreachable: k('aiStudio.error.unreachable'),
    server: k('aiStudio.error.server'),
  },
  mockSource: k('aiStudio.source.mock'),
  simulatedTools: k('aiStudio.workspace.simulatedTools'),
  regenerateRequest: k('aiStudio.request.regenerate'),
  statusRequest: k('aiStudio.request.status'),
  aiGenerated: k('aiStudio.answer.aiGenerated'),
  codeBlock: k('aiStudio.answer.codeBlock'),
  answerFailed: k('aiStudio.answer.failed'),
  statusRetryNote: k('aiStudio.answer.statusRetryNote'),
  askStatus: k('aiStudio.answer.askStatus'),
  retry: k('aiStudio.answer.retry'),
  toolEvents: k('aiStudio.workspace.toolEvents'),
  noToolEvents: k('aiStudio.workspace.noToolEvents'),
  conversationFiles: k('aiStudio.workspace.files'),
  noFiles: k('aiStudio.workspace.noFiles'),
  security: k('aiStudio.workspace.security'),
  source: k('aiStudio.workspace.source'),
  modeFact: k('aiStudio.workspace.mode'),
  trial: k('aiStudio.workspace.trial'),
  live: k('aiStudio.workspace.live'),
  actions: k('aiStudio.workspace.actions'),
  noActionWithoutApproval: k('aiStudio.workspace.noActionWithoutApproval'),
  prompts: {
    report: k('aiStudio.prompt.report'),
    reportWeek: k('aiStudio.prompt.reportWeek'),
    reportMonth: k('aiStudio.prompt.reportMonth'),
    orders: k('aiStudio.prompt.orders'),
    ordersLate: k('aiStudio.prompt.ordersLate'),
    ordersRule: k('aiStudio.prompt.ordersRule'),
  },
  slash: {
    report: k('aiStudio.slash.report'),
    orders: k('aiStudio.slash.orders'),
    automation: k('aiStudio.slash.automation'),
  },
};

function resolve<T>(keys: Keys<T>, language: AppLanguage): T {
  return Object.fromEntries(
    Object.entries(keys).map(([field, key]) => [
      field,
      typeof key === 'string'
        ? translate(language, key as MessageKey)
        : resolve(key as Keys<unknown>, language),
    ]),
  ) as T;
}

const cache = new Map<AppLanguage, StudioStrings>();

/** Texts for a language. */
export function studioStrings(language: AppLanguage): StudioStrings {
  let strings = cache.get(language);
  if (!strings) {
    strings = {
      ...resolve(KEYS, language),
      stepSummary: (at, total, step) =>
        translate(language, 'aiStudio.flow.stepSummary', { at, total, step }),
      approve: (title) => translate(language, 'aiStudio.request.approve', { title }),
      reject: (title) => translate(language, 'aiStudio.request.reject', { title }),
    };
    cache.set(language, strings);
  }
  return strings;
}

/** Texts for the current UI language. */
export function useStudioStrings(): StudioStrings {
  return studioStrings(useLanguage());
}
