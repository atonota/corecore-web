import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { ColorField } from '../fields/SpecializedFields';

/**
 * Frappe accepts a Color value only as `#rrggbb` (`form/controls/color.js`).
 * The picker never writes `rgb(...)` or an eight digit value. The text box is not covered here.
 */
function Harness({ initial, onWrite }: { initial: string; onWrite: (next: string) => void }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <span id="color-label">Etiket Rengi</span>
      <ColorField
        value={value}
        readOnly={false}
        locale="tr"
        a11y={{
          controlId: 'color',
          labelId: 'color-label',
          ariaDescribedBy: undefined,
          ariaInvalid: false,
        }}
        onChange={(next) => {
          onWrite(next);
          setValue(next);
        }}
      />
    </>
  );
}

function find(selector: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(selector);
  if (!element) throw new Error(`Missing element: ${selector}`);
  return element;
}

const swatch = () => find('.ant-color-picker-trigger .ant-color-picker-color-block-inner');

async function openPicker(initial: string) {
  const user = userEvent.setup();
  const onWrite = vi.fn<(next: string) => void>();
  render(<Harness initial={initial} onWrite={onWrite} />);
  await user.click(find('.ant-color-picker-trigger'));
  const pasteHex = async (hex: string) => {
    await user.clear(find('.ant-color-picker-hex-input input'));
    await user.paste(hex);
  };
  return { user, onWrite, pasteHex };
}

describe('renk alanı: Frappe Color biçimi', () => {
  it.each(['', '#ff0000'])(
    'seçilen rengi #rrggbb yazar ve seçicide gösterir (ilk değer "%s")',
    async (initial) => {
      const { onWrite, pasteHex } = await openPicker(initial);
      await pasteHex('1a2b3c');

      expect(onWrite.mock.calls).toEqual([['#1a2b3c']]);
      expect(screen.getByRole('textbox', { name: 'Etiket Rengi' })).toHaveValue('#1a2b3c');
      expect(swatch()).toHaveStyle({ background: 'rgb(26, 43, 60)' });
    },
  );

  it.each(['', '#ff0000'])(
    'saydam renk yapıştırılınca saydamlığı atar (ilk değer "%s")',
    async (initial) => {
      const { onWrite, pasteHex } = await openPicker(initial);
      await pasteHex('#1a2b3c80');

      expect(onWrite.mock.calls).toEqual([['#1a2b3c']]);
      expect(swatch()).toHaveStyle({ background: 'rgb(26, 43, 60)' });
    },
  );

  it('temizleme düğmesi yalnız boş değer yazar', async () => {
    const { user, onWrite } = await openPicker('#1a2b3c');
    await user.click(find('.ant-color-picker-operation .ant-color-picker-clear'));

    expect(onWrite.mock.calls).toEqual([['']]);
    expect(screen.getByRole('textbox', { name: 'Etiket Rengi' })).toHaveValue('');
    expect(find('.ant-color-picker-trigger .ant-color-picker-clear')).toBeInTheDocument();
  });

  it('saydamlık denetimi göstermez', async () => {
    await openPicker('#1a2b3c');

    // The hue slider is the only slider.
    expect(
      document.querySelectorAll('.ant-color-picker-slider-group [role="slider"]'),
    ).toHaveLength(1);
    expect(document.querySelector('.ant-color-picker-alpha-input')).toBeNull();
  });
});
