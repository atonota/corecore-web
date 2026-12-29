/** The one note about a page asked for with the keyboard. `MenuFocus` reads it when a page opens. */
export const pageRequest = {
  /** Did the latest press come from the keyboard? */
  byKey: false,
  /** The address that takes the focus when it opens. */
  path: null as string | null,
};

/**
 * A control that opens a page without a link calls this just before `navigate`.
 * A mouse or touch press leaves no note, so the focus then stays where it is.
 */
export function expectPage(to: string) {
  if (pageRequest.byKey) pageRequest.path = new URL(to, window.location.origin).pathname;
}
