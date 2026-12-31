export function decimalSeparatorOf(numberFormat: string | null | undefined): '.' | ',' {
  return numberFormat === '#.###,##' || numberFormat === '# ###,##' ? ',' : '.';
}
