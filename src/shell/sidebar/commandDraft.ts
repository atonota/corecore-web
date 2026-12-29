import { useState } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

import { routes } from '../paths';

/** The text of the command field and its setter. */
export type CommandDraft = readonly [text: string, setText: (text: string) => void];

/**
 * Keeps the text of the command field. The menu owns it, because the field goes away with its flyout.
 *
 * The text goes only when the assistant page really opens with this question. A leave question that
 * stops the move changes no address, so the text stays. Another workspace starts with an empty field.
 */
export function useCommandDraft(workspace: string | undefined): CommandDraft {
  const [text, setText] = useState('');
  const { key, pathname, state } = useLocation();
  const type = useNavigationType();
  const [seen, setSeen] = useState({ key, workspace });
  if (seen.key !== key || seen.workspace !== workspace) {
    setSeen({ key, workspace });
    const arrived =
      seen.key !== key &&
      type !== 'POP' &&
      pathname === routes.assistant() &&
      (state as { q?: string } | null)?.q === text.trim();
    const moved = seen.workspace !== undefined && seen.workspace !== workspace;
    if (arrived || moved) setText('');
  }
  return [text, setText];
}
