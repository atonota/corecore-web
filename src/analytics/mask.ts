/**
 * Session recording mask (CW-P43). Input fields never enter the recording.
 * Yandex Metrica does not record the content of `ym-hide-content` elements and the keys of
 * `ym-disable-keys` elements. New fields get the classes too.
 */
const FIELDS = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';
export const MASK_CLASSES = ['ym-hide-content', 'ym-disable-keys'] as const;

function mark(root: ParentNode) {
  if (root instanceof Element && root.matches(FIELDS)) root.classList.add(...MASK_CLASSES);
  root.querySelectorAll(FIELDS).forEach((el) => el.classList.add(...MASK_CLASSES));
}

/** Masks every field now and later. Returns a function that stops watching. */
export function maskInputFields(doc: Document): () => void {
  mark(doc);
  if (typeof MutationObserver === 'undefined') return () => undefined;
  const observer = new MutationObserver((records) => {
    for (const r of records) r.addedNodes.forEach((n) => n instanceof Element && mark(n));
  });
  observer.observe(doc.documentElement, { childList: true, subtree: true });
  return () => observer.disconnect();
}
