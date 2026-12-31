import { useEffect, type RefObject } from 'react';

const PROPERTY = '--record-header-block';

/** The nearest box that scrolls vertically, or the page. The header sticks to it. The focus moves a `hidden` box, too. */
function scrollerOf(element: Element): Element {
  for (let at = element.parentElement; at; at = at.parentElement)
    if (/auto|scroll|hidden/.test(getComputedStyle(at).overflowY)) return at;
  return document.documentElement;
}

/** A wrapped title can have its first line covered even if its middle is visible. */
export function isInView(element: Element): boolean {
  const box = element.getBoundingClientRect();
  // jsdom has no layout, so it cannot say what is on top.
  if (!document.elementFromPoint) return true;
  return [box.top + 1, box.top + box.height / 2].every((y) => {
    const hit = document.elementFromPoint(box.left + 1, y);
    return element.contains(hit);
  });
}

/**
 * Keeps the sticky record header off a field that gets the focus without a press on it.
 * Tab does this, and so do the arrows of a phone keyboard.
 *
 * It writes the header height and a small gap to `--record-header-block` on the page. The scroll padding uses it
 * (RecordView.css, shell.css). The height follows wrapped and enlarged text, so no fixed number fits.
 * WebKit does not apply the padding to every field. Then the page moves by the covered part.
 * `screen` is the state of the page: the header exists only in some states.
 */
export function useHeaderHeight(
  headerRef: RefObject<HTMLElement | null>,
  screen: string,
  textAlert: boolean,
): void {
  useEffect(() => {
    const header = headerRef.current;
    const root = header?.closest<HTMLElement>('.rv-root');
    if (!header || !root || typeof ResizeObserver === 'undefined') return undefined;
    const page = document.documentElement.style;
    const measure = () => {
      const gap = parseFloat(getComputedStyle(root).getPropertyValue('--rv-space-md')) || 0;
      // With an open question the header may scroll with the form. Then it covers nothing.
      const sticks = getComputedStyle(header).position === 'sticky';
      page.setProperty(PROPERTY, sticks ? `${header.offsetHeight + gap}px` : '0px');
    };
    // Opening a text alert can unpin the header without changing its size. Measure before focus.
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(header, { box: 'border-box' });

    let frame = 0;
    let pressed: Element | null = null;
    let releaseFrame = 0;
    const clearPress = () => {
      cancelAnimationFrame(releaseFrame);
      pressed = null;
    };
    const release = () => {
      // Keep label clicks through their default focus action, then forget a press on help text.
      if (pressed) releaseFrame = requestAnimationFrame(clearPress);
    };
    const press = ({ target }: Event) => {
      clearPress();
      const at = target instanceof Element ? target : null;
      // A press on the label gives the focus to the field.
      pressed = at?.closest('.rv-field') ?? at;
    };
    const uncover = ({ target }: FocusEvent) => {
      // A press on this field must not move the page under the finger or the pointer.
      const own = target instanceof Node && pressed?.contains(target);
      pressed = null;
      if (own) return;
      cancelAnimationFrame(frame);
      // The browser moves the page first.
      frame = requestAnimationFrame(() => {
        if (!(target instanceof Element) || header.contains(target)) return;
        const scroller = scrollerOf(header);
        // The focus sits inside the drawn frame of these controls. The whole frame must be seen.
        const frameBox =
          target.closest('.ant-select, .ant-checkbox-wrapper, .ant-input-affix-wrapper') ?? target;
        const box = frameBox.getBoundingClientRect();
        const edge = header.getBoundingClientRect();
        // The padding starts at the top edge of the box that scrolls, not at the screen edge.
        const start =
          scroller === document.documentElement ? 0 : scroller.getBoundingClientRect().top;
        const covered = start + parseFloat(getComputedStyle(scroller).scrollPaddingTop) - box.top;
        // A panel taller than the free room stays where the browser put it.
        const fits = box.height < scroller.clientHeight - edge.height;
        if (fits && covered > 0) scroller.scrollBy({ top: -covered });
      });
    };
    root.addEventListener('pointerdown', press, true);
    // A release or a subsequent Tab can start outside the form.
    document.addEventListener('pointerup', release, true);
    document.addEventListener('pointercancel', clearPress, true);
    document.addEventListener('keydown', clearPress, true);
    root.addEventListener('focusin', uncover);
    return () => {
      observer.disconnect();
      page.removeProperty(PROPERTY);
      cancelAnimationFrame(frame);
      clearPress();
      root.removeEventListener('pointerdown', press, true);
      document.removeEventListener('pointerup', release, true);
      document.removeEventListener('pointercancel', clearPress, true);
      document.removeEventListener('keydown', clearPress, true);
      root.removeEventListener('focusin', uncover);
    };
  }, [headerRef, screen, textAlert]);
}
