import { Prompts, Sender } from '@ant-design/x';
import { useImeSearch } from '@/components/controls/useImeSearch';
import { LocalizedXProvider } from '@/app/locale/LocalizedXProvider';
import { Segmented } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { useMessage } from '@/app/locale';

import { COMMAND_MODE_KEYS, type CommandMode } from '../commandMode';
import { expectPage } from '../layout/pageRequest';
import type { QuickAction } from '../nav';
import { routes } from '../paths';
import { useViewData } from '../view-data';
import type { CommandDraft } from './commandDraft';
import { SearchResults, type SearchState } from './SearchResults';

export type { CommandMode };

interface CommandBoxProps {
  /** The text of the field. It outlives this box: see `useCommandDraft`. */
  draft: CommandDraft;
  /** Quick actions. If the list is empty the section is not rendered. No made-up suggestions are shown. */
  actions?: readonly QuickAction[];
  onSubmitted?: () => void;
  mode?: CommandMode | undefined;
  onModeChange?: ((mode: CommandMode) => void) | undefined;
}

/**
 * Command box. A submitted request goes to the assistant page.
 * This version produces no reply. No fake reply is shown.
 * In "Ara" mode the text goes to the global search (G-93) if the shell has a search connection.
 * The hits appear below the field. The permission filter stays on the server.
 */
export function CommandBox({
  draft: [value, setValue],
  actions = [],
  onSubmitted,
  mode: controlledMode,
  onModeChange,
}: CommandBoxProps) {
  const m = useMessage();
  const [localMode, setLocalMode] = useState<CommandMode>('ask');
  const mode = controlledMode ?? localMode;
  const setMode = (next: CommandMode) => {
    setLocalMode(next);
    onModeChange?.(next);
  };
  const navigate = useNavigate();
  const search = useViewData()?.search;
  const [found, setFound] = useState<SearchState>({ kind: 'idle' });
  const running = useRef<AbortController | null>(null);
  // Hits of another mode are not kept.
  const searching = mode === 'search' && search !== undefined;
  // An open request stops when the box closes, the mode changes or a new search starts.
  useEffect(() => () => running.current?.abort(), [searching]);
  if (!searching && found.kind !== 'idle') setFound({ kind: 'idle' });

  const runSearch = (q: string) => {
    if (!search) return;
    running.current?.abort();
    const ctrl = new AbortController();
    running.current = ctrl;
    setFound({ kind: 'loading' });
    search.search(q, ctrl.signal).then(
      (hits) => {
        if (!ctrl.signal.aborted) setFound({ kind: 'done', hits });
      },
      () => {
        if (!ctrl.signal.aborted) setFound({ kind: 'failed' });
      },
    );
  };

  const submit = (text: string) => {
    const q = text.trim();
    if (!q) return;
    if (searching) {
      // The text stays in the field so the user can refine the search.
      runSearch(q);
      return;
    }
    // The text stays until the assistant page opens. A leave question may still stop the move.
    expectPage(routes.assistant());
    navigate(routes.assistant(), { state: { q, mode } });
    onSubmitted?.();
  };

  const ime = useImeSearch((text) => {
    if (searching) submit(text);
  });

  // A page action opens the page. A request action sends the request to the assistant.
  const runAction = (action: QuickAction | undefined) => {
    if (!action) return;
    if (action.to) {
      expectPage(action.to);
      navigate(action.to);
      onSubmitted?.();
      return;
    }
    if (action.prompt) submit(action.prompt);
  };

  return (
    <LocalizedXProvider>
      <section className="shell-cmd" aria-label={m('shell.command.label')}>
        <div className="shell-cmd-box" {...ime.composition}>
          <Segmented<CommandMode>
            block
            aria-label={m('shell.command.modeLabel')}
            value={mode}
            onChange={setMode}
            options={[
              { value: 'ask', label: m(COMMAND_MODE_KEYS.ask) },
              { value: 'do', label: m(COMMAND_MODE_KEYS.do) },
              { value: 'search', label: m(COMMAND_MODE_KEYS.search) },
            ]}
          />
          <Sender
            className="shell-sender"
            value={value}
            onChange={(v) => setValue(v)}
            onSubmit={(text) => {
              if (!ime.composing.current) submit(text);
            }}
            placeholder={m('shell.command.placeholder')}
          />
        </div>
        {searching && <SearchResults state={found} onOpen={onSubmitted} />}
        {actions.length > 0 && (
          <div className="shell-chips" role="group" aria-label={m('shell.command.suggestions')}>
            <Prompts
              // The library draws a plain box. The button inside makes it work with the keyboard, too.
              items={actions.map((a) => ({
                key: a.key,
                label: (
                  <button type="button" className="shell-chip">
                    {a.label}
                  </button>
                ),
              }))}
              onItemClick={({ data }) => runAction(actions.find((a) => a.key === data.key))}
            />
          </div>
        )}
      </section>
    </LocalizedXProvider>
  );
}
