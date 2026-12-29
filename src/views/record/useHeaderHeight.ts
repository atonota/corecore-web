import { useEffect, type RefObject } from 'react';

const PROPERTY = '--record-header-block';

/** The nearest box that scrolls vertically, or the page. */
function scrollerOf(element: Element): Element {
  for (let at = element.parentElement; at; at = at.parentElement)
    if (/auto|scroll/.test(getComputedStyle(at).overflowY)) return at;
  return document.documentElement;
}

/**
 * Keeps the sticky record header off the field that has the keyboard focus.
 *
 * It writes the header height and a small gap to `--record-header-block` on the page. The scroll padding uses it
 * (RecordView.css, shell.css). The height follows wrapped and enlarged text, so no fixed number fits.
 * WebKit does not apply the padding to every field. Then the page moves by the covered part.
 * `screen` is the state of the page: the header exists only in some states.
 */
export function useHeaderHeight(headerRef: RefObject<HTMLElement | null>, screen: string): void {
  useEffect(() => {
    const header = headerRef.current;
    const root = header?.closest<HTMLElement>('.rv-root');
    if (!header || !root || typeof ResizeObserver === 'undefined') return undefined;
    const page = document.documentElement.style;
    const observer = new ResizeObserver(() => {
      const gap = parseFloat(getComputedStyle(root).getPropertyValue('--rv-space-md')) || 0;
      page.setProperty(PROPERTY, `${header.offsetHeight + gap}px`);
    });
    observer.observe(header, { box: 'border-box' });

    let frame = 0;
    const uncover = ({ target }: FocusEvent) => {
      cancelAnimationFrame(frame);
      // The browser moves the page first.
      frame = requestAnimationFrame(() => {
        // A click must not move the page under the pointer.
        if (!(target instanceof Element) || root.dataset['rvKbd'] !== 'true') return;
        if (header.contains(target)) return;
        const scroller = scrollerOf(header);
        const box = target.getBoundingClientRect();
        const edge = header.getBoundingClientRect();
        const covered = parseFloat(getComputedStyle(scroller).scrollPaddingTop) - box.top;
        // A panel taller than the free room stays where the browser put it.
        const fits = box.height < scroller.clientHeight - edge.height;
        if (fits && box.top < edge.bottom && covered > 0) scroller.scrollBy({ top: -covered });
      });
    };
    root.addEventListener('focusin', uncover);
    return () => {
      observer.disconnect();
      page.removeProperty(PROPERTY);
      cancelAnimationFrame(frame);
      root.removeEventListener('focusin', uncover);
    };
  }, [headerRef, screen]);
}
