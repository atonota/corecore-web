import type { DocField, SelectChoice } from './types';

/**
 * The choices of a select field. The server may send them as a list. Without the list they are
 * the lines of `options`. A line is trimmed, and an empty line is not a choice.
 */
export function deriveSelectChoices(field: DocField): SelectChoice[] {
  if (field.choices && field.choices.length > 0) {
    return field.choices.map((choice) => ({ value: choice.value, label: choice.label }));
  }
  if (typeof field.options === 'string' && field.options.length > 0) {
    return field.options
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
      .map((line) => ({ value: line, label: line }));
  }
  return [];
}
