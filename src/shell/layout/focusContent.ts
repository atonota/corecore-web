/** The `id` of the shell's `main` element. */
export const CONTENT_ID = 'main';

/**
 * Moves focus to the page content. `main` is a focus target only while it holds the focus.
 * A permanent `tabindex` would also focus it on every click on the page text.
 */
export function focusContent(options?: FocusOptions): boolean {
  const main = document.getElementById(CONTENT_ID);
  if (!main) return false;
  const release = () => {
    // The window lost focus, not the content. Focus comes back here.
    if (document.activeElement === main) return;
    main.removeAttribute('tabindex');
    main.removeEventListener('blur', release);
  };
  main.tabIndex = -1;
  main.addEventListener('blur', release);
  main.focus(options);
  // An `inert` content takes no focus, for example below an open menu. Then nothing stays behind.
  release();
  return document.activeElement === main;
}
