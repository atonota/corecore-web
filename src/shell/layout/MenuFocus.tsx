import { useEffect } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

import { routes } from '../paths';
import { CONTENT_ID, focusContent } from './focusContent';
import { pageRequest } from './pageRequest';

/** Is this inside the question about an unsaved draft? The record view marks it (`UnsavedGuard`). */
const asks = (at: Element | null) => !!at?.closest('[data-leave-question]');

/**
 * A page opened with the keyboard from the menu, the command box or the phone bottom bar takes the
 * focus (WCAG 2.4.1).
 * Otherwise the rest of the menu stays between the focus and the new page.
 *
 * The press only notes the address. Focus moves when the router really shows that address, so a leave
 * question that stops the move also keeps the focus. Mouse, touch and browser Back change nothing.
 */
export function MenuFocus() {
  const { key, pathname } = useLocation();
  const type = useNavigationType();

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
        ? at?.closest('#shell-drawer, .shell-bar') && !link.target
        : at?.closest('.shell-fly-ai');
      pageRequest.byKey = pressed;
      pageRequest.path = pressed && ours ? (link?.pathname ?? routes.assistant()) : null;
      pageRequest.barLink = link?.closest('.shell-bar') ? link : null;
    };
    // A slow page arrives later. Somebody who moves on while waiting keeps the new place.
    const onKey = (event: KeyboardEvent) => {
      const at = event.target instanceof Element ? event.target : null;
      if ((event.key === 'Tab' || event.key.startsWith('Arrow')) && !asks(at))
        pageRequest.path = null;
    };
    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('keydown', onKey, true);
      pageRequest.path = null;
    };
  }, []);

  // The key changes with every move, also when the link of the open page is chosen again.
  useEffect(() => {
    const { path, barLink } = pageRequest;
    pageRequest.path = null;
    pageRequest.barLink = null;
    if (path === null || type === 'POP') return;
    // A link notes the full address. The other controls note the address without the panel's base path.
    if (path !== window.location.pathname && path !== pathname) return;
    // The new page may already have placed the focus itself. A later placement also wins.
    const active = document.activeElement;
    if (document.getElementById(CONTENT_ID)?.contains(active)) return;
    // A screen reader moves the focus without a key press. The place chosen in the bar meanwhile wins.
    if (barLink && active !== barLink && active !== document.body) return;
    focusContent();
  }, [key, type, pathname]);

  return null;
}
