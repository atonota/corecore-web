/**
 * ProPR bulgusu 6 (PR #4): sarmalayıcı `styles.popup.root` alanını her zaman doldurur.
 * antd bu alan doluyken `dropdownStyle` değerini okumaz. Sarmalayıcı iki değeri birleştirir.
 */
import { render } from '@testing-library/react';
import { ConfigProvider } from 'antd';
import { describe, expect, it } from 'vitest';

import { antdComponentConfig } from '@/design/antd-theme';

import { Select } from '.';

function popupOf(props: Parameters<typeof Select>[0]) {
  render(
    <ConfigProvider {...antdComponentConfig}>
      <Select aria-label="Durum" open options={[{ value: 'a', label: 'A' }]} {...props} />
    </ConfigProvider>,
  );
  const popup = document.querySelector<HTMLElement>('.atonota-select-popup');
  if (!popup) throw new Error('Açılır panel bulunamadı');
  return popup;
}

describe('Select popup style', () => {
  it('applies dropdownStyle to the popup', () => {
    expect(popupOf({ dropdownStyle: { maxWidth: 321 } }).style.maxWidth).toBe('321px');
  });

  it('lets styles.popup.root win over dropdownStyle', () => {
    const popup = popupOf({
      dropdownStyle: { maxWidth: 321, maxHeight: 111 },
      styles: { popup: { root: { maxWidth: 222 } } },
    });
    expect(popup.style.maxWidth).toBe('222px');
    expect(popup.style.maxHeight).toBe('111px');
  });

  it('keeps the attached panel free of the app-wide inline corner', () => {
    expect(popupOf({ dropdownStyle: { maxWidth: 321 } }).style.borderRadius).toBe('');
  });
});
