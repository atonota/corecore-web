import { X } from '@phosphor-icons/react';
import { type ReactNode, useEffect, useId, useRef } from 'react';
import { Link } from 'react-router-dom';

import { useFormat } from '@/app/locale';
import { useDisplayNames } from '@/shell/display-names';

import { useCollectionText } from './messages';
import { displayCell } from './presentation';
import { SheetCloseProvider } from './sheet-close';
import type { CollectionDefinition, CollectionRow } from './types';

/**
 * Phone bottom sheet of one list row (CW-P1). It shows every field of the row.
 * The sheet is a modal `<dialog>`. It stays inside `.collection`, so the collection variables apply.
 * Escape, the close button and a tap on the dimmed area close it. Focus then goes back to the row.
 */
export function RecordSheet({
  definition,
  row,
  recordHref,
  actions,
  onClose,
}: {
  definition: CollectionDefinition;
  row: CollectionRow;
  recordHref?: ((name: string) => string) | undefined;
  /** Actions at the end of the sheet. They close it with `useSheetClose()`. */
  actions?: ReactNode;
  /** `opened`: the sheet closes because the user opened the record. */
  onClose: (opened?: boolean) => void;
}) {
  const text = useCollectionText();
  const format = useFormat();
  const names = useDisplayNames();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const closing = useRef(false);
  const lead = definition.columns.find((field) => field.fieldname !== 'name');
  const hasName = definition.columns.some((field) => field.fieldname === 'name');

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    return () => {
      if (dialog.open && typeof dialog.close === 'function') dialog.close();
    };
  }, []);

  /** The closing slide runs first. With reduced motion there is no animation, so it closes at once. */
  function close(after?: () => void) {
    const dialog = ref.current;
    if (!dialog || closing.current) return;
    closing.current = true;
    dialog.dataset['state'] = 'closing';
    const animations = typeof dialog.getAnimations === 'function' ? dialog.getAnimations() : [];
    void Promise.all(animations.map((animation) => animation.finished.catch(() => undefined))).then(
      () => {
        // The modal sheet closes first. Only then can focus move back to the page.
        if (dialog.open && typeof dialog.close === 'function') dialog.close();
        onClose();
        after?.();
      },
    );
  }

  return (
    <dialog
      ref={ref}
      className="collection-sheet"
      aria-labelledby={titleId}
      onCancel={(event) => {
        // Escape: the closing slide runs before the sheet leaves.
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        // A tap on the dimmed area outside the sheet closes it.
        if (event.target === event.currentTarget) {
          const box = event.currentTarget.getBoundingClientRect();
          const inside =
            event.clientX >= box.left &&
            event.clientX <= box.right &&
            event.clientY >= box.top &&
            event.clientY <= box.bottom;
          if (!inside) close();
        }
      }}
    >
      <div className="collection-sheet-header">
        <h3 id={titleId} className="collection-sheet-title">
          {lead
            ? displayCell(row, lead, format, text, names.record)
            : names.record(definition.doctype, row.name)}
        </h3>
        <button
          type="button"
          className="collection-sheet-close collection-hit"
          aria-label={text('collection.sheet.close')}
          // The close button takes focus first when the sheet opens.
          autoFocus
          onClick={() => close()}
        >
          <X aria-hidden />
        </button>
      </div>
      <div className="collection-sheet-body">
        <dl className="collection-sheet-fields">
          {definition.columns.map((field) => (
            <div key={field.fieldname}>
              <dt>{field.label}</dt>
              <dd>{displayCell(row, field, format, text, names.record)}</dd>
            </div>
          ))}
          {!hasName && (
            <div>
              <dt>{text('collection.sheet.recordName')}</dt>
              <dd>{names.record(definition.doctype, row.name)}</dd>
            </div>
          )}
        </dl>
        {recordHref && (
          <p className="collection-sheet-link">
            <Link
              className="collection-record-link"
              to={recordHref(row.name)}
              onClick={(event) => {
                // A new tab or window leaves this page as it is.
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                // At once, without the slide: a question about a draft must not wait behind the sheet.
                ref.current?.close?.();
                onClose(true);
              }}
            >
              {text('collection.sheet.openRecord')}
            </Link>
          </p>
        )}
        <SheetCloseProvider value={close}>{actions}</SheetCloseProvider>
      </div>
    </dialog>
  );
}
