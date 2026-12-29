import { beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';

import { installTextareaMeasureStyle } from './textarea-measure';

const HIDDEN = 'visibility:hidden !important;position:absolute !important;height:0 !important';

function textarea(name: string): HTMLTextAreaElement {
  const el = document.createElement('textarea');
  el.setAttribute('name', name);
  return el;
}

describe('ölçüm kutusunun stili', () => {
  // The browser blocks the `style` attribute under the live policy. The native call must not see it.
  let native: MockInstance<Element['setAttribute']>;
  beforeEach(() => {
    native = vi.spyOn(Element.prototype, 'setAttribute');
    installTextareaMeasureStyle();
    installTextareaMeasureStyle();
  });

  it('ölçüm kutusunun stilini öznitelik yerine stil nesnesine yazar', () => {
    const box = textarea('hiddenTextarea');
    native.mockClear();
    box.setAttribute('style', HIDDEN);
    expect(native).not.toHaveBeenCalled();
    expect(box.style.visibility).toBe('hidden');
    expect(box.style.position).toBe('absolute');
    expect(box.style.getPropertyPriority('visibility')).toBe('important');
  });

  it('yeni ölçüm eski ölçümün stilini siler', () => {
    const box = textarea('hiddenTextarea');
    box.setAttribute('style', 'width: 10px');
    box.setAttribute('style', HIDDEN);
    expect(box.style.width).toBe('');
  });

  it('ölçüm kutusunun öteki özniteliklerine dokunmaz', () => {
    const box = textarea('hiddenTextarea');
    box.setAttribute('wrap', 'off');
    expect(box.getAttribute('wrap')).toBe('off');
    expect(native).toHaveBeenCalledWith('wrap', 'off');
  });

  it('başka metin alanlarına ve öğelere dokunmaz', () => {
    const field = textarea('note');
    field.setAttribute('style', 'color: red');
    expect(native).toHaveBeenCalledWith('style', 'color: red');
    native.mockClear();
    document.createElement('div').setAttribute('style', 'color: red');
    expect(native).toHaveBeenCalledWith('style', 'color: red');
  });
});
