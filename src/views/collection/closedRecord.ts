/** VIEW-13: the record page writes the record it closes here. The list gives its row the lost focus. */
export const closedRecord = { name: '' };

/**
 * VIEW-13: the open record and the list beside it tell each other about a change on the server.
 * The record page calls without names after a write. The list calls with the names it deleted.
 */
export const recordChanges = new Set<(deleted?: readonly string[]) => void>();
