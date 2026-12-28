/**
 * antd does not read `dropdownStyle` when `styles.popup.root` is set.
 * The wrapper merges both values into the dropdown style (AJA-5884).
 */
import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Select } from '.';

function popupOf(props: Parameters<typeof Select>[0]) {
  render(<Select aria-label="Durum" open options={[{ value: 'a', label: 'A' }]} {...props} />);
  const popup = document.querySelector<HTMLElement>('.atonota-select-popup');
  if (!popup) throw new Error('Açılır kutu bulunamadı');
  return popup;
}

describe('Select popup style', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('applies dropdownStyle to the popup', () => {
    expect(popupOf({ dropdownStyle: { maxWidth: 321 } }).style.maxWidth).toBe('321px');
  });

  it('lets styles.popup.root win over dropdownStyle and keeps the rest', () => {
    const popup = popupOf({
      dropdownStyle: { maxWidth: 321, maxHeight: 111 },
      styles: { popup: { root: { maxWidth: 222 } } },
    });
    expect(popup.style.maxWidth).toBe('222px');
    expect(popup.style.maxHeight).toBe('111px');
  });

  it('does not hand the deprecated dropdownStyle prop to antd', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    popupOf({ dropdownStyle: { maxWidth: 321 } });
    expect(error.mock.calls.flat().join(' ')).not.toMatch(/dropdownStyle/);
  });

  it('adds no inline corner, so the attached corners in controls.css stay', () => {
    expect(popupOf({ dropdownStyle: { maxWidth: 321 } }).style.borderRadius).toBe('');
  });
});

it('keeps aria-required on the combobox and not on the box around it', () => {
  const { getByRole, container } = render(
    <Select aria-label="Durum" aria-required options={[{ value: 'a', label: 'A' }]} />,
  );
  expect(getByRole('combobox')).toHaveAttribute('aria-required', 'true');
  expect(container.querySelector('.ant-select')).not.toHaveAttribute('aria-required');
});
