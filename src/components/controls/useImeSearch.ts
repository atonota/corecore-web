import { useCallback, useRef } from 'react';
import type { CompositionEvent } from 'react';

// Keep the controlled input live. Only the search waits for the committed text.
export function useImeSearch(search: (value: string) => void, cancelPending?: () => void) {
  const composing = useRef(false);
  const committed = useRef<string | null>(null);

  const reset = useCallback(() => {
    composing.current = false;
    committed.current = null;
  }, []);

  const composition = {
    onCompositionStartCapture() {
      composing.current = true;
      committed.current = null;
      cancelPending?.();
    },
    onCompositionEndCapture({ target }: CompositionEvent) {
      if (!composing.current) return;
      reset();
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
        committed.current = target.value;
        search(target.value);
      }
    },
  };

  function onSearch(value: string) {
    if (composing.current) return;
    // Some inputs emit a final change after compositionend.
    const duplicate = committed.current === value;
    committed.current = null;
    if (!duplicate) search(value);
  }

  return { composition, composing, onSearch, reset };
}
