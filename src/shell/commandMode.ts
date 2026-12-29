import type { MessageKey } from '@/app/locale';

export type CommandMode = 'ask' | 'do' | 'search';

/** Name of each command mode. The command field and the identity strip show the same name. */
export const COMMAND_MODE_KEYS = {
  ask: 'shell.command.question',
  do: 'shell.command.do',
  search: 'aiStudio.mode.search',
} as const satisfies Record<CommandMode, MessageKey>;
