/**
 * Block editor of one Workspace (CW-P185). It adds permitted ready blocks, moves blocks and undoes
 * steps. Frappe stores the order through its own `save_page` endpoint; this screen keeps no copy.
 */
import { Alert, Button, Select } from 'antd';
import { useCallback, useId, useRef, useState } from 'react';

import { newLayoutBlock, type LayoutBlock, type WorkspaceBlockClient } from '@/api';
import { useMessage } from '@/app/locale';

import { failureKind, useRead, type FailureKind } from '../data';
import { ResourceView } from '../shared';
import { useCustomizationCopy } from './messages';

export function BlockEditor({
  client,
  workspace,
}: {
  client: WorkspaceBlockClient;
  workspace: string;
}) {
  const c = useCustomizationCopy();
  const m = useMessage();
  const [revision, setRevision] = useState(0);
  const load = useCallback(
    async (signal: AbortSignal) => {
      void revision;
      const [layout, permitted] = await Promise.all([
        client.readLayout(workspace, { signal }),
        client.listPermitted({ signal }),
      ]);
      return { layout, permitted };
    },
    [client, workspace, revision],
  );
  // Keep the editor on screen while a save reloads it, so keyboard focus is not lost.
  const read = useRead(load, `blocks:${workspace}`, true);
  // Local edits and their undo steps; `undefined` means the saved order is shown.
  const [draft, setDraft] = useState<LayoutBlock[]>();
  const [history, setHistory] = useState<LayoutBlock[][]>([]);
  const [pick, setPick] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<'saved' | FailureKind>();
  const list = useRef<HTMLOListElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const id = useId();

  return (
    <ResourceView state={read.state} retry={read.refresh}>
      {({ layout, permitted }) => {
        const blocks = draft ?? layout.blocks;
        const label = (block: LayoutBlock) =>
          permitted.find((item) => item.kind === block.type && item.name === block.label)?.label ??
          block.label;
        const used = new Set(blocks.map((block) => `${block.type}\n${block.label}`));
        // Only blocks Frappe lets this user read are offered, so a forbidden block cannot be added.
        const options = permitted
          .filter((item) => !used.has(`${item.kind}\n${item.name}`))
          .map((item) => ({ value: `${item.kind}\n${item.name}`, label: item.label }));
        const change = (next: LayoutBlock[]) => {
          setHistory((steps) => [...steps, blocks]);
          setDraft(next);
          setNotice(undefined);
        };
        const move = (index: number, step: -1 | 1, direction: 'up' | 'down') => {
          const next = [...blocks];
          const [block] = next.splice(index, 1);
          if (!block) return;
          next.splice(index + step, 0, block);
          change(next);
          focusBlock(block.id, direction);
        };
        // Moves focus to a block's button (the same direction first), or to the heading if none is enabled.
        const focusBlock = (blockId: string | undefined, direction: 'up' | 'down' = 'up') => {
          requestAnimationFrame(() => {
            const row = blockId
              ? list.current?.querySelector(`[data-block="${CSS.escape(blockId)}"]`)
              : null;
            const same = row?.querySelector<HTMLButtonElement>(`[data-move="${direction}"]`);
            const other = row?.querySelector<HTMLButtonElement>('button:not([disabled])');
            (same && !same.disabled ? same : (other ?? heading.current))?.focus();
          });
        };
        const add = () => {
          const item = permitted.find((entry) => `${entry.kind}\n${entry.name}` === pick);
          if (!item) return;
          const block = newLayoutBlock(item);
          change([...blocks, block]);
          setPick(undefined);
          focusBlock(block.id);
        };
        const save = async () => {
          setBusy(true);
          try {
            await client.saveLayout(workspace, { ...layout, blocks });
            // Show the saved order until the reload ends; a second save sends no widget row again.
            setDraft(blocks.map(({ added: _added, ...block }) => block));
            setHistory([]);
            setNotice('saved');
            setRevision((value) => value + 1);
            focusBlock(undefined);
          } catch (error) {
            setNotice(failureKind(error, true));
          } finally {
            setBusy(false);
          }
        };
        return (
          <section className="module-stack customization-form" aria-label={c.blocks}>
            <h3 ref={heading} tabIndex={-1}>
              {c.blocks}
            </h3>
            {blocks.length === 0 ? (
              <p>{c.noBlocks}</p>
            ) : (
              <ol ref={list} className="module-records" aria-label={c.blocks}>
                {blocks.map((block, index) => (
                  <li className="module-record" key={block.id} data-block={block.id}>
                    <div>{label(block)}</div>
                    <div className="module-actions">
                      <Button
                        data-move="up"
                        aria-label={`${c.moveUp}: ${label(block)}`}
                        disabled={busy || index === 0}
                        onClick={() => move(index, -1, 'up')}
                      >
                        {c.moveUp}
                      </Button>
                      <Button
                        data-move="down"
                        aria-label={`${c.moveDown}: ${label(block)}`}
                        disabled={busy || index === blocks.length - 1}
                        onClick={() => move(index, 1, 'down')}
                      >
                        {c.moveDown}
                      </Button>
                    </div>
                  </li>
                ))}
              </ol>
            )}
            <label htmlFor={`${id}-pick`}>{c.readyBlock}</label>
            <Select
              id={`${id}-pick`}
              className="customization-select"
              value={pick}
              options={options}
              disabled={busy || options.length === 0}
              placeholder={options.length === 0 ? c.noReadyBlocks : c.pickBlock}
              onChange={setPick}
            />
            <div className="module-actions">
              <Button disabled={busy || !pick} onClick={add}>
                {c.addBlock}
              </Button>
              <Button
                disabled={busy || history.length === 0}
                onClick={() => {
                  const previous = history.at(-1);
                  setHistory((steps) => steps.slice(0, -1));
                  setDraft(history.length === 1 ? undefined : previous);
                  // The button turns off after the last step, so focus moves to the heading.
                  if (history.length === 1) focusBlock(undefined);
                }}
              >
                {c.undo}
              </Button>
              <Button
                type="primary"
                disabled={history.length === 0}
                loading={busy}
                onClick={() => void save()}
              >
                {c.saveBlocks}
              </Button>
            </div>
            <p role="status" className="customization-status">
              {notice === 'saved' ? c.blocksSaved : ''}
            </p>
            {notice && notice !== 'saved' && (
              <Alert
                role="alert"
                type="error"
                message={notice === 'forbidden' ? c.refused : m(`modules.common.${notice}`)}
              />
            )}
          </section>
        );
      }}
    </ResourceView>
  );
}
