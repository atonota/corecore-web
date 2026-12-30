import type { MouseEvent } from 'react';

import { useMessage } from '@/app/locale';

import { CONTENT_ID, focusContent } from './focusContent';
import './skip-link.css';

function skip(event: MouseEvent) {
  // A modified click belongs to the browser, for example "open in a new tab".
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  // The address and the history stay as they are, so the router and the leave guard see no change.
  if (focusContent()) event.preventDefault();
}

/** First Tab stop of the shell: jumps over the menu (WCAG 2.4.1). Off the screen without focus. */
export function SkipLink() {
  const m = useMessage();
  return (
    // `tabIndex` keeps the link in the Tab order of macOS WebKit, like the menu links.
    <a className="shell-skip" href={`#${CONTENT_ID}`} tabIndex={0} data-nav-link onClick={skip}>
      {m('shell.nav.skipToContent')}
    </a>
  );
}
