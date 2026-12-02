import { X } from '@phosphor-icons/react';
import type { KeyboardEvent, ReactNode, Ref } from 'react';
import { useId } from 'react';

import { t } from '../messages';
import { AssistSample } from './AssistSample';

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
  panelRef: Ref<HTMLDivElement>;
  closeRef: Ref<HTMLButtonElement>;
  /**
   * Panel content. The content belongs to the `ai-studio` work; the shell only provides the slot.
   * Without content the panel shows the sample flow of the six steps (AJA-4330).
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
  const titleId = useId();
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
      hidden={mode !== 'sheet' && !open}
      onKeyDown={onKeyDown}
      {...(mode === 'dock' ? { role: 'complementary' } : { role: 'dialog', 'aria-modal': true })}
    >
      <div className="shell-assist-head">
        <h2 id={titleId} className="shell-assist-title">
          {t.assist.title}
        </h2>
        <button
          ref={closeRef}
          type="button"
          className="shell-iconbtn"
          aria-label={t.assist.close}
          onClick={onClose}
        >
          <X aria-hidden="true" />
        </button>
      </div>
      <div className="shell-assist-body">{children ?? <AssistSample />}</div>
    </div>
  );
}
