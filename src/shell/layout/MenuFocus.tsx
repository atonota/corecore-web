import { useEffect, useRef } from 'react';
import { useHref, useLocation, useNavigationType } from 'react-router-dom';

import { routes } from '../paths';
import { CONTENT_ID, focusContent } from './focusContent';

/** Is this inside the question about an unsaved draft? The record view marks it (`UnsavedGuard`). */
const asks = (at: Element | null) => !!at?.closest('[data-leave-question]');

/**
 * A page opened from the menu with the keyboard takes the focus (WCAG 2.4.1).
 * Otherwise the rest of the menu stays between the focus and the new page.
 *
 * The press only notes the address. Focus moves when the router really shows that address, so a leave
 * question that stops the move also keeps the focus. Mouse, touch and browser Back change nothing.
 */
export function MenuFocus() {
  const { key } = useLocation();
  const type = useNavigationType();
  const assistant = useHref(routes.assistant());
  const wanted = useRef<string | null>(null);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const at = event.target instanceof Element ? event.target : null;
      const link = at?.closest<HTMLAnchorElement>('a[href]');
      // A button that answers the leave question keeps the note. Any other place drops it.
      if (!link && asks(at)) return;
      // The browser reports a key press on a link as a click without a pointer (`detail` 0).
      const pressed =
        event.detail === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
      const ours = link
        ? at?.closest('#shell-drawer') && !link.target
        : at?.closest('.shell-fly-ai');
      wanted.current = pressed && ours ? (link?.pathname ?? assistant) : null;
    };
    // A slow page arrives later. Somebody who moves on while waiting keeps the new place.
    const onKey = (event: KeyboardEvent) => {
      const at = event.target instanceof Element ? event.target : null;
      if ((event.key === 'Tab' || event.key.startsWith('Arrow')) && !asks(at))
        wanted.current = null;
    };
    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [assistant]);

  // The key changes with every move, also when the link of the open page is chosen again.
  useEffect(() => {
    const path = wanted.current;
    wanted.current = null;
    if (path === null || type === 'POP' || window.location.pathname !== path) return;
    // The new page may already have placed the focus itself. A later placement also wins.
    if (document.getElementById(CONTENT_ID)?.contains(document.activeElement)) return;
    focusContent();
  }, [key, type]);

  return null;
}
