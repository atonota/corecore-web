import { Checkbox } from 'antd';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { CollectionButton as Button } from './CollectionControls';
import { useCollectionText } from './messages';

/**
 * Bulk action row and delete preview.
 * The constraint note is shown as soon as selection mode opens, before any record is selected.
 * Bulk approval has no server endpoint, so no approval flow is offered (CW-P64).
 * The row is drawn only while at least one record is selected.
 * The delete button in the preview stays disabled until the preview has been read.
 */
export function BulkActions({
  selected,
  noteId,
  onClear,
  onDelete,
}: {
  selected: readonly string[];
  /** Id of the constraint note. The select button refers to it with aria-describedby. */
  noteId: string;
  /** Clears the selection. Focus moves to the select button. */
  onClear: () => void;
  /**
   * Deletes the selected records on the server. If omitted, the delete-selected button is not rendered.
   * The caller manages the result text and focus.
   */
  onDelete?: ((names: readonly string[]) => Promise<void>) | undefined;
}) {
  const text = useCollectionText();
  const id = useId();
  const deleteId = id + '-delete';
  const previewId = id + '-preview';
  const [preview, setPreview] = useState<{ names: string; read: boolean }>();
  const [busy, setBusy] = useState(false);
  // The focus target is focused after rendering. For example, when the preview closes, focus returns to the button that opened it.
  const focusTarget = useRef<string | undefined>(undefined);
  useLayoutEffect(() => {
    if (!focusTarget.current) return;
    document.getElementById(focusTarget.current)?.focus();
    focusTarget.current = undefined;
  });
  const names = selected.join(', ');
  // If the selection changes, the old preview is invalid and closes.
  const open = onDelete && preview?.names === names ? preview : undefined;
  const note = (
    <p id={noteId} className="collection-bulk-note">
      {text(onDelete ? 'collection.bulk.approveUnavailable' : 'collection.bulk.actionsUnavailable')}
    </p>
  );
  if (selected.length === 0) return note;
  function close() {
    setPreview(undefined);
    focusTarget.current = deleteId;
  }
  function start() {
    setPreview({ names, read: false });
    focusTarget.current = previewId + '-ack';
  }
  async function remove() {
    if (!onDelete || busy) return;
    setBusy(true);
    try {
      await onDelete([...selected]);
    } finally {
      setBusy(false);
      setPreview(undefined);
      // If selected records remain, focus returns to the delete-selected button.
      focusTarget.current = deleteId;
    }
  }
  return (
    <>
      {note}
      <div
        role="region"
        aria-label={text('collection.bulk.region')}
        aria-describedby={noteId}
        className="collection-bulk"
      >
        <strong>{text('collection.bulk.selectedCount', { count: selected.length })}</strong>
        {onDelete && (
          <Button
            id={deleteId}
            disabled={busy}
            aria-expanded={!!open}
            aria-controls={open ? previewId : undefined}
            onClick={start}
          >
            {text('collection.bulk.deleteSelected')}
          </Button>
        )}
        <Button
          disabled={busy}
          onClick={() => {
            setPreview(undefined);
            onClear();
          }}
        >
          {text('collection.bulk.clearSelection')}
        </Button>
      </div>
      {open && (
        <div
          id={previewId}
          role="region"
          aria-label={text('collection.bulk.previewRegion')}
          className="collection-preview"
          aria-busy={busy}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && !busy) {
              event.stopPropagation();
              close();
            }
          }}
        >
          <p>
            <strong>{text('collection.bulk.previewTitle')}</strong>{' '}
            {text('collection.bulk.deleteSummary', { count: selected.length, names })}
          </p>
          <p>{text('collection.bulk.deleteRisk')}</p>
          <Checkbox
            id={previewId + '-ack'}
            className="collection-checkbox collection-hit"
            checked={open.read}
            disabled={busy}
            onChange={(event) => {
              setPreview({ ...open, read: event.target.checked });
            }}
          >
            {text('collection.bulk.previewAck')}
          </Checkbox>
          <div className="collection-preview-actions">
            <Button
              disabled={!open.read || busy}
              onClick={() => {
                void remove();
              }}
            >
              {text('collection.bulk.delete')}
            </Button>
            <Button disabled={busy} onClick={close}>
              {text('collection.bulk.cancel')}
            </Button>
          </div>
          <p role="status">{busy ? text('collection.bulk.deleting') : ''}</p>
        </div>
      )}
    </>
  );
}
