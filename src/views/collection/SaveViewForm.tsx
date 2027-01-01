// Names the current list query and saves it as a view with one write (CW-P168).
import { FloppyDisk } from '@phosphor-icons/react';
import { useEffect, useRef, useState } from 'react';

import { CollectionButton as Button, CollectionInput as Input } from './CollectionControls';
import { useCollectionText } from './messages';

/** The server keeps at most this many characters of a name (`ViewInput.label`). */
const LABEL_MAX = 80;

export function SaveViewForm({ onSave }: { onSave: (label: string) => Promise<void> }) {
  const text = useCollectionText();
  // The shared button takes no ref. Focus returns to the button inside this box.
  const openRef = useRef<HTMLSpanElement>(null);
  const returnFocus = useRef(false);
  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState('');
  const [state, setState] = useState<'idle' | 'saving' | 'error'>('idle');
  useEffect(() => {
    if (open || !returnFocus.current) return;
    returnFocus.current = false;
    openRef.current?.querySelector('button')?.focus();
  }, [open]);
  const close = () => {
    returnFocus.current = true;
    setOpen(false);
    setLabel('');
    setState('idle');
  };
  if (!open) {
    return (
      <span ref={openRef}>
        <Button icon={<FloppyDisk aria-hidden />} onClick={() => setOpen(true)}>
          {text('collection.saveView.open')}
        </Button>
      </span>
    );
  }
  const name = label.trim();
  return (
    <form
      className="collection-save-view"
      aria-label={text('collection.saveView.open')}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && state !== 'saving') close();
      }}
      onSubmit={(event) => {
        event.preventDefault();
        if (!name || state === 'saving') return;
        setState('saving');
        onSave(name).then(close, () => setState('error'));
      }}
    >
      <label>
        <span>{text('collection.saveView.name')}</span>
        <Input
          autoFocus
          readOnly={state === 'saving'}
          value={label}
          maxLength={LABEL_MAX}
          onChange={(event) => setLabel(event.target.value)}
        />
      </label>
      <Button type="primary" htmlType="submit" disabled={!name} loading={state === 'saving'}>
        {text('collection.saveView.submit')}
      </Button>
      <Button disabled={state === 'saving'} onClick={close}>
        {text('collection.saveView.cancel')}
      </Button>
      {state === 'error' && <p role="alert">{text('collection.saveView.failed')}</p>}
    </form>
  );
}
