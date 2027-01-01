import { X } from '@phosphor-icons/react';
import type { KeyboardEvent, ReactNode, Ref, RefObject } from 'react';
import { lazy, Suspense, useId, useLayoutEffect, useState } from 'react';

import { useMessage } from '@/app/locale';

import { useReducedMotion } from '../layout/useMedia';
import { usePresence } from '../layout/usePresence';
import { shellTokens } from '../tokens';
import { useViewData } from '../view-data/useViewData';
import { AssistSample } from './AssistSample';
// The chat styles ship with the shell. A stylesheet that loads late keeps WebKit from moving
// focus back to the assist button when the panel closes (CW-P53).
import './conductor.css';

// The chat is in its own chunk. The shell loads it only when the conductor is connected (CW-P53).
const ConductorChat = lazy(() =>
  import('./ConductorChat').then((module) => ({ default: module.ConductorChat })),
);

export const ASSIST_PANEL_ID = 'shell-assist';

/**
 * - `dock`: a column beside the page on wide screens.
 * - `overlay`: a dialog on the right, on top of the page. Used when the page would get too narrow.
 * - `sheet`: a full-height dialog that opens from the bottom on phones.
 */
export type AssistPanelMode = 'dock' | 'overlay' | 'sheet';

interface AssistPanelProps {
  open: boolean;
  mode: AssistPanelMode;
  onClose: () => void;
  panelRef: RefObject<HTMLDivElement>;
  closeRef: Ref<HTMLButtonElement>;
  /**
   * Panel content. The content belongs to the `ai-studio` work; the shell only provides the slot.
   * Without content the panel shows the conductor chat when it is connected (CW-P53),
   * otherwise the sample flow of the six steps (AJA-4330).
   */
  children?: ReactNode;
}

/**
 * Assist panel slot. On wide screens it is the right-hand grid column and does not cover the content.
 * If the page would get too narrow, it opens on top of the page from the right (AJA-4341).
 * On phones it opens full height from the bottom. The focus dim is not used.
 */
export function AssistPanel({
  open,
  mode,
  onClose,
  panelRef,
  closeRef,
  children,
}: AssistPanelProps) {
  const m = useMessage();
  const titleId = useId();
  const conductor = useViewData()?.conductor;
  // The chat chunk loads when the panel first opens. It then stays mounted, so the chat is kept.
  const [opened, setOpened] = useState(open);
  if (open && !opened) setOpened(true);
  // On a tablet the panel slides out when it closes (AJA-5235). During the motion it stays drawn,
  // but it is out of the accessibility tree and takes no input. Other modes hide it at once.
  const reduced = useReducedMotion();
  // The panel is hidden when its slide really ends. Closed while it still opens, it slides back
  // a shorter way and is hidden earlier.
  const presence = usePresence(
    open,
    mode === 'overlay' && !reduced ? shellTokens.assist.duration : 0,
    { ref: panelRef, property: 'translate' },
  );
  const closing = !open && presence === 'closing' && mode === 'overlay';
  // React 18 has no `inert` property. The attribute is set before the browser paints.
  useLayoutEffect(() => {
    panelRef.current?.toggleAttribute('inert', closing);
  }, [closing, panelRef]);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    e.preventDefault();
    onClose();
  };
  return (
    <div
      ref={panelRef}
      id={ASSIST_PANEL_ID}
      className="shell-assist"
      aria-labelledby={titleId}
      data-open={open ? 'true' : 'false'}
      data-mode={mode}
      // On wide screens a closed panel takes no space in the grid and is not drawn.
      hidden={mode !== 'sheet' && !open && !closing}
      aria-hidden={closing ? true : undefined}
      onKeyDown={onKeyDown}
      {...(mode === 'dock' ? { role: 'complementary' } : { role: 'dialog', 'aria-modal': true })}
    >
      <div className="shell-assist-head">
        <h2 id={titleId} className="shell-assist-title">
          {m('shell.assist.title')}
        </h2>
        <button
          ref={closeRef}
          type="button"
          className="shell-iconbtn"
          aria-label={m('shell.assist.close')}
          onClick={onClose}
        >
          <X aria-hidden="true" />
        </button>
      </div>
      <div className="shell-assist-body">
        {children ??
          (conductor ? (
            opened && (
              <Suspense fallback={null}>
                <ConductorChat conductor={conductor} />
              </Suspense>
            )
          ) : (
            <AssistSample />
          ))}
      </div>
    </div>
  );
}
