import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { ColorField } from '../fields/SpecializedFields';
import { HARNESS_META } from '../harness/expenseFixture';
import { validateRecordDraft } from '../validation';

/**
 * Frappe accepts a Color value only as `#rrggbb` (`form/controls/color.js`).
 * The picker always writes six digits. The form also checks the code typed into the text box.
 */
function Harness({
  initial,
  onWrite,
  readOnly = false,
}: {
  initial: string;
  onWrite: (next: string) => void;
  readOnly?: boolean;
}) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <span id="color-label">Etiket Rengi</span>
      <ColorField
        value={value}
        readOnly={readOnly}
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

const swatch = () => find('.rv-color-trigger .rv-color-swatch');

async function openPicker(initial: string) {
  const user = userEvent.setup();
  const onWrite = vi.fn<(next: string) => void>();
  render(<Harness initial={initial} onWrite={onWrite} />);
  await user.click(screen.getByRole('button', { name: 'Etiket Rengi' }));
  const pasteHex = async (hex: string) => {
    await user.clear(find('.ant-color-picker-hex-input input'));
    await user.paste(hex);
  };
  return { user, onWrite, pasteHex };
}

describe('renk alanı: Frappe Color biçimi', () => {
  it.each(['rgb(1,2,3)', '#123', '#12345678', '123456', '#00aacc ', '#12gh90', ' '])(
    '"%s" renk kodunu kabul etmez',
    (tag_color) => {
      const errors = validateRecordDraft(HARNESS_META, { tag_color }, 'tr');
      expect(errors['tag_color']).toContain('#00aacc');
    },
  );

  it.each(['', '#1a2B3C'])('"%s" değerini kabul eder', (tag_color) => {
    expect(validateRecordDraft(HARNESS_META, { tag_color }, 'tr')['tag_color']).toBeUndefined();
  });

  it('kullanıcı eski kayıt rengini değiştirmediyse diğer alanları kaydedebilir', () => {
    const original = { tag_color: 'rgb(1,2,3)' };
    const options = { isExistingRecord: true, baseRecord: original };
    expect(validateRecordDraft(HARNESS_META, original, 'tr', options)['tag_color']).toBeUndefined();
    const updated = { tag_color: 'rgb(4,5,6)' };
    expect(validateRecordDraft(HARNESS_META, updated, 'tr', options)['tag_color']).toContain(
      '#00aacc',
    );
  });

  it('alt satırdaki geçersiz rengi satır numarasıyla bildirir', () => {
    const meta = structuredClone(HARNESS_META);
    const color = meta.schema.fields.find((field) => field.fieldtype === 'Color');
    const child = meta.child_tables['Expense Item'];
    if (!child || !color) throw new Error('Örnek kayıt alanları eksik.');
    child.fields = [color];
    const items = [{ tag_color: '#00aacc' }, { tag_color: 'rgb(1,2,3)' }];
    expect(validateRecordDraft(meta, { items }, 'tr')['items']).toMatch(/2.*Etiket Rengi.*#00aacc/);
  });

  it.each(['', '#ff0000'])(
    'seçilen rengi #rrggbb yazar ve seçicide gösterir (ilk değer "%s")',
    async (initial) => {
      const { onWrite, pasteHex } = await openPicker(initial);
      await pasteHex('1a2b3c');

      expect(onWrite.mock.calls).toEqual([['#1a2b3c']]);
      expect(screen.getByRole('textbox', { name: 'Etiket Rengi' })).toHaveValue('#1a2b3c');
      expect(swatch()).toHaveStyle({ backgroundColor: 'rgb(26, 43, 60)' });
    },
  );

  it.each(['', '#ff0000'])(
    'saydam renk yapıştırılınca saydamlığı atar (ilk değer "%s")',
    async (initial) => {
      const { onWrite, pasteHex } = await openPicker(initial);
      await pasteHex('#1a2b3c80');

      expect(onWrite.mock.calls).toEqual([['#1a2b3c']]);
      expect(swatch()).toHaveStyle({ backgroundColor: 'rgb(26, 43, 60)' });
    },
  );

  it('temizleme düğmesi yalnız boş değer yazar', async () => {
    const { user, onWrite } = await openPicker('#1a2b3c');
    await user.click(screen.getByRole('button', { name: 'Rengi temizle' }));

    expect(onWrite.mock.calls).toEqual([['']]);
    expect(screen.getByRole('textbox', { name: 'Etiket Rengi' })).toHaveValue('');
    expect(document.querySelector('.rv-color-swatch')).toBeNull();
  });

  it('salt okunur rengi değiştirmez ve seçiciyi açmaz', async () => {
    const onWrite = vi.fn();
    render(<Harness initial="#1a2b3c" onWrite={onWrite} readOnly />);
    const button = screen.getByRole('button', { name: 'Etiket Rengi' });
    expect(button).toBeDisabled();
    await userEvent.click(button);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Etiket Rengi' })).toHaveAttribute('readonly');
    expect(onWrite).not.toHaveBeenCalled();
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
