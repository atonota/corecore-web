import { Checkbox } from 'antd';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { CollectionButton as Button } from './CollectionControls';
import { useCollectionText } from './messages';

/**
 * Toplu işlem satırı ve önizleme. Satır yalnız en az bir kayıt seçiliyken çizilir.
 * Önizleme okunmadan "Onayla" düğmesi kapalı kalır.
 */
export function BulkActions({
  selected,
  onClear,
  onDelete,
}: {
  selected: readonly string[];
  /** Seçimi kaldırır. Odak "Seç" düğmesine taşınır. */
  onClear: () => void;
  /**
   * Seçilen kayıtları sunucuda siler. Verilmezse "Seçilenleri sil" düğmesi çizilmez.
   * Sonuç metnini ve odağı çağıran yönetir.
   */
  onDelete?: ((names: readonly string[]) => Promise<void>) | undefined;
}) {
  const text = useCollectionText();
  const id = useId();
  const approveId = id + '-approve';
  const deleteId = id + '-delete';
  const previewId = id + '-preview';
  const [preview, setPreview] = useState<{
    action: 'approve' | 'delete';
    names: string;
    read: boolean;
    done: boolean;
  }>();
  const [busy, setBusy] = useState(false);
  // Odak hedefi çizimden sonra odaklanır. Örneğin önizleme kapanınca odak açan düğmeye döner.
  const focusTarget = useRef<string | undefined>(undefined);
  useLayoutEffect(() => {
    if (!focusTarget.current) return;
    document.getElementById(focusTarget.current)?.focus();
    focusTarget.current = undefined;
  });
  const names = selected.join(', ');
  // Seçim değişirse eski önizleme geçersizdir ve kapanır.
  const open = preview?.names === names ? preview : undefined;
  if (selected.length === 0) return null;
  const openerId = open?.action === 'delete' ? deleteId : approveId;
  function close() {
    setPreview(undefined);
    focusTarget.current = openerId;
  }
  function start(action: 'approve' | 'delete') {
    setPreview({ action, names, read: false, done: false });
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
      // Kalan seçili kayıt varsa odak "Seçilenleri sil" düğmesine döner.
      focusTarget.current = deleteId;
    }
  }
  const deleting = open?.action === 'delete';
  return (
    <>
      <div role="region" aria-label={text('collection.bulk.region')} className="collection-bulk">
        <strong>{text('collection.bulk.selectedCount', { count: selected.length })}</strong>
        <Button
          id={approveId}
          disabled={busy}
          aria-expanded={open?.action === 'approve'}
          aria-controls={open?.action === 'approve' ? previewId : undefined}
          onClick={() => {
            start('approve');
          }}
        >
          {text('collection.bulk.approveSelected')}
        </Button>
        {onDelete && (
          <Button
            id={deleteId}
            disabled={busy}
            aria-expanded={deleting}
            aria-controls={deleting ? previewId : undefined}
            onClick={() => {
              start('delete');
            }}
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
            {text(deleting ? 'collection.bulk.deleteSummary' : 'collection.bulk.previewSummary', {
              count: selected.length,
              names,
            })}
          </p>
          <p>{text(deleting ? 'collection.bulk.deleteRisk' : 'collection.bulk.risk')}</p>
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
                if (deleting) void remove();
                else setPreview({ ...open, done: true });
              }}
            >
              {text(deleting ? 'collection.bulk.delete' : 'collection.bulk.approve')}
            </Button>
            <Button disabled={busy} onClick={close}>
              {text('collection.bulk.cancel')}
            </Button>
          </div>
          <p role="status">
            {busy
              ? text('collection.bulk.deleting')
              : open.done
                ? text('collection.bulk.notConnected')
                : ''}
          </p>
        </div>
      )}
    </>
  );
}
