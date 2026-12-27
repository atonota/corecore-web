export function indexBaseRows(
  baseValue: unknown,
): ReadonlyMap<string, Readonly<Record<string, unknown>>> {
  const rowsByName = new Map<string, Readonly<Record<string, unknown>>>();
  if (!Array.isArray(baseValue)) {
    return rowsByName;
  }
  for (const entry of baseValue) {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      continue;
    }
    const row = entry as Readonly<Record<string, unknown>>;
    const rowName = Object.hasOwn(row, 'name') ? row['name'] : undefined;
    if (typeof rowName === 'string' && rowName.trim().length > 0) {
      rowsByName.set(rowName, row);
    }
  }
  return rowsByName;
}
