import type { MessageKey } from '@/app/locale';

export type CommandMode = 'ask' | 'do' | 'search';

/** Name of each command mode. The command field and the identity strip show the same name. */
export const COMMAND_MODE_KEYS = {
  ask: 'shell.command.modes.ask',
  do: 'shell.command.modes.do',
  search: 'shell.command.modes.search',
} as const satisfies Record<CommandMode, MessageKey>;
