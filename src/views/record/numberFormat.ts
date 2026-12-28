export function decimalSeparatorOf(numberFormat: string | undefined): '.' | ',' {
  return numberFormat === '#.###,##' || numberFormat === '# ###,##' ? ',' : '.';
}
