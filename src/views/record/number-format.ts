/** Frappe uses the final separator before ## for decimals, including Indian grouping. */
export function numberInputFormat(pattern: string | undefined) {
  const match = pattern?.match(/^([#,.' ]+)([.,])#+$/);
  if (!match) return {};
  const integer = match[1] ?? '';
  const decimal = match[2] ?? '.';
  const group = integer.match(/[^#]/)?.[0];
  const indian = group && integer.split(group).at(-2)?.length === 2;
  return {
    decimalSeparator: decimal,
    formatter(value: string | number | undefined, info: { userTyping: boolean; input: string }) {
      if (info.userTyping) return info.input;
      const [whole = '', fraction] = String(value ?? '').split('.');
      const digits = group ? whole.replace(/\B(?=(\d{3})+(?!\d))/g, group) : whole;
      const grouped =
        indian && group && /\d{4}$/.test(whole)
          ? whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, group) + group + whole.slice(-3)
          : digits;
      return fraction === undefined ? grouped : grouped + decimal + fraction;
    },
    parser(value: string | undefined) {
      const raw = value ?? '';
      const normalized = (group ? raw.split(group).join('') : raw).replace(decimal, '.');
      return normalized;
    },
  };
}
