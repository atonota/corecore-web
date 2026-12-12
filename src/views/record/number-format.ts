/**
 * Frappe uses the final separator before ## for decimals, including Indian grouping.
 * Patterns such as `#,###` and `#.###` only group digits and have no decimal part.
 */
export function numberInputFormat(pattern: string | undefined) {
  const parts = pattern?.match(/^#+(?:([,.' ])(?:(###?)\1)*###)?(?:([.,])#+)?$/);
  if (!parts) return {};
  const [, group = '', secondaryGroup, decimal = group === '.' ? ',' : '.'] = parts;
  const boundaries = secondaryGroup === '##' ? /\B(?=(\d{2})*\d{3}$)/g : /\B(?=(\d{3})+$)/g;
  return {
    decimalSeparator: decimal,
    formatter(value: string | number | undefined, info: { userTyping: boolean; input: string }) {
      if (info.userTyping) return info.input;
      return String(value ?? '')
        .replace('.', decimal)
        .replace(/^-?\d+/, (integer) => integer.replace(boundaries, group));
    },
    parser(value: string | undefined) {
      return (value ?? '').replaceAll(group, '').replace(decimal, '.');
    },
  };
}
