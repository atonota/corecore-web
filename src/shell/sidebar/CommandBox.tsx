import { Prompts } from '@ant-design/x';
import { useImeSearch } from '@/components/controls/useImeSearch';
import { LocalizedXProvider } from '@/app/locale/LocalizedXProvider';
import { Button, Input, Segmented } from 'antd';
import { useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { useMessage } from '@/app/locale';

import { COMMAND_MODE_KEYS, type CommandMode } from '../commandMode';
import { expectPage } from '../layout/pageRequest';
import type { QuickAction } from '../nav';
import { useViewData } from '../view-data';
import { SearchResults, type SearchState } from './SearchResults';

export type { CommandMode };

interface CommandBoxProps {
  /** Quick actions. If the list is empty the section is not rendered. No made-up suggestions are shown. */
  actions?: readonly QuickAction[];
  onSubmitted?: () => void;
  mode?: CommandMode | undefined;
  onModeChange?: ((mode: CommandMode) => void) | undefined;
}

/** Scope private drafts, examples and pending requests to the current session. */
export function CommandBox(props: CommandBoxProps) {
  const data = useViewData();
  const scope = JSON.stringify([data?.workspaces?.current, data?.account?.user, !!data?.search]);
  // The module data has its own chunk and arrives later. Its first arrival is not a new session.
  const owner = data?.modules && JSON.stringify([data.modules.tenant, data.modules.user]);
  const [seen, setSeen] = useState({ owner, session: 0 });
  if (owner && owner !== seen.owner)
    setSeen({ owner, session: seen.owner ? seen.session + 1 : seen.session });
  return <CommandSession key={`${scope}${seen.session}`} {...props} />;
}

/** Only record search has a transport. Example modes never consume or send a draft. */
function CommandSession({
  actions = [],
  onSubmitted,
  mode: controlledMode,
  onModeChange,
}: CommandBoxProps) {
  const m = useMessage();
  const [localMode, setLocalMode] = useState<CommandMode>('search');
  const mode = controlledMode ?? localMode;
  const setMode = (next: CommandMode) => {
    setExample('');
    setLocalMode(next);
    onModeChange?.(next);
  };
  const [value, setValue] = useState('');
  const notice = useId();
  const [example, setExample] = useState('');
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

  const ime = useImeSearch((text) => {
    if (searching && text.trim()) runSearch(text.trim());
  });

  // Navigation stays usable without a model. Sample prompts only show a local preview.
  const runAction = (action: QuickAction | undefined) => {
    if (!action) return;
    if (action.to) {
      expectPage(action.to);
      navigate(action.to);
      onSubmitted?.();
      return;
    }
    if (action.prompt) {
      setMode('do');
      setExample(action.prompt);
    }
  };

  return (
    <LocalizedXProvider>
      <section className="shell-cmd" aria-label={m('shell.command.label')}>
        <div className="shell-cmd-box" {...ime.composition}>
          <p id={notice}>{m(search ? 'shell.command.notice' : 'shell.command.offline')}</p>
          {search && (
            <Segmented<CommandMode>
              block
              aria-label={m('shell.command.modeLabel')}
              value={mode}
              onChange={setMode}
              options={[
                { value: 'search', label: m(COMMAND_MODE_KEYS.search) },
                { value: 'ask', label: m(COMMAND_MODE_KEYS.ask) },
                { value: 'do', label: m(COMMAND_MODE_KEYS.do) },
              ]}
            />
          )}
          {searching && (
            <Input.Search
              className="shell-sender"
              value={value}
              aria-label={m('shell.command.placeholder')}
              aria-describedby={notice}
              onChange={(event) => setValue(event.target.value)}
              onSearch={ime.onSearch}
              // Text alone gives a button without the primary class. The dark theme would miss it.
              enterButton={<Button type="primary">{m(COMMAND_MODE_KEYS.search)}</Button>}
              placeholder={m('shell.command.placeholder')}
            />
          )}
          {mode !== 'search' && (
            <p role="status">
              {example ? (
                <>
                  {m('shell.command.example')} · {example}
                </>
              ) : (
                m(mode === 'ask' ? 'shell.command.sampleQuestion' : 'shell.command.sampleTask')
              )}
            </p>
          )}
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
                    {a.prompt && `${m('shell.command.example')} · `}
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
