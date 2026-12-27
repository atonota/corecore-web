/**
 * Text in a number field that is not a clear number in the user's country. Example: `1,2345` in the US.
 * The form holds it in place of a number, so the text stays in the field and the form is not saved.
 */
export class UnreadNumber {
  constructor(
    readonly text: string,
    /** `true` once the user left the field or pressed Enter. Only then the field shows the error. */
    readonly settled = false,
  ) {}

  /** The text never goes to the server: `JSON.stringify` leaves the key out. */
  toJSON(): undefined {
    return undefined;
  }
}
