import { Popconfirm } from 'antd';
import type { PopconfirmProps } from 'antd';
import { useState, type ReactElement, type ReactNode } from 'react';

import { DIALOG_ROOT, useFocusReturn } from './focus-return';
import { assertResultLabel } from './labels';
import './dialog.css';

export interface ConfirmPopoverProps {
  title: ReactNode;
  description?: ReactNode;
  /** Says the result, for example "Remove link". "OK" alone fails in development. */
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  danger?: boolean;
  placement?: PopconfirmProps['placement'];
  children: ReactElement;
}

const BUTTON = { className: 'atonota-button atonota-dialog-action' };

/**
 * Shared short confirm. Buttons stack in a narrow area. Closing returns focus to the trigger.
 * A click outside that moves focus to another field keeps focus there.
 */
export function ConfirmPopover({
  title,
  description,
  confirmLabel,
  cancelLabel,
  onConfirm,
  danger,
  placement,
  children,
}: ConfirmPopoverProps) {
  assertResultLabel(confirmLabel);
  const [open, setOpen] = useState(false);
  const { restore, restoreIfLost } = useFocusReturn(open);

  return (
    <Popconfirm
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        // Escape and a click outside arrive here. The click may have focused another field.
        if (!next) requestAnimationFrame(restoreIfLost);
      }}
      title={title}
      description={description}
      okText={confirmLabel}
      cancelText={cancelLabel}
      okButtonProps={{ ...BUTTON, danger: danger ?? false }}
      cancelButtonProps={BUTTON}
      onConfirm={() => {
        setOpen(false);
        onConfirm();
        requestAnimationFrame(restore);
      }}
      onCancel={() => {
        setOpen(false);
        requestAnimationFrame(restore);
      }}
      {...(placement ? { placement } : {})}
      classNames={{ body: 'atonota-dialog-box atonota-popconfirm-box' }}
      rootClassName={`${DIALOG_ROOT} atonota-popconfirm`}
    >
      {children}
    </Popconfirm>
  );
}
