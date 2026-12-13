import { Drawer } from 'antd';
import type { DrawerProps } from 'antd';
import { useEffect } from 'react';

import { DIALOG_ROOT, focusIsLost, useEscapeWhileOpening, useFocusReturn } from './focus-return';
import './dialog.css';

export type SidePanelProps = Omit<DrawerProps, 'afterOpenChange' | 'onClose' | 'open'> & {
  open: boolean;
  onClose: () => void;
};

/** Shared side panel. Closing returns focus to the opener. */
export function SidePanel({ rootClassName, classNames, open, onClose, ...props }: SidePanelProps) {
  const { restoreIfLost } = useFocusReturn(open);
  useEscapeWhileOpening(open, onClose);

  // The panel can close before its open step ends, for example on a quick Escape.
  // Drawer then never calls afterOpenChange(false) and focus falls to the page body.
  // So focus also returns one frame after closing, unless the user already moved it elsewhere.
  useEffect(() => {
    if (open) return undefined;
    const frame = requestAnimationFrame(restoreIfLost);
    return () => cancelAnimationFrame(frame);
  }, [open, restoreIfLost]);

  return (
    <Drawer
      {...props}
      open={open}
      onClose={onClose}
      afterOpenChange={(visible) => {
        if (visible) return;
        if (focusIsLost()) {
          restoreIfLost();
          return;
        }
        // The user moved focus out of the panel on purpose. rc-drawer focuses the opener right
        // after this call and has no setting to stop it. So the chosen element gets focus back.
        const chosen = document.activeElement;
        restoreIfLost();
        queueMicrotask(() => {
          if (
            chosen instanceof HTMLElement &&
            chosen.isConnected &&
            document.activeElement !== chosen
          )
            chosen.focus({ preventScroll: true });
        });
      }}
      classNames={{
        ...classNames,
        wrapper: classNames?.wrapper
          ? `atonota-dialog-box ${classNames.wrapper}`
          : 'atonota-dialog-box',
        header: classNames?.header
          ? `atonota-dialog-header ${classNames.header}`
          : 'atonota-dialog-header',
      }}
      rootClassName={
        rootClassName
          ? `${DIALOG_ROOT} atonota-side-panel ${rootClassName}`
          : `${DIALOG_ROOT} atonota-side-panel`
      }
    />
  );
}
