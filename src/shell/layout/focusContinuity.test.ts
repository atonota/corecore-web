// Rule 6 fallback (AJA-3668): a rebuilt element gets its focus and selection back.
import { afterEach, describe, expect, it } from 'vitest';

import { FOCUS_KEY_ATTR, restoreFocus, snapshotFocus } from './focusContinuity';

afterEach(() => {
  document.body.innerHTML = '';
});

function field(root: HTMLElement, value: string) {
  const wrap = document.createElement('div');
  wrap.setAttribute(FOCUS_KEY_ATTR, 'not');
  const input = document.createElement('input');
  input.value = value;
  wrap.append(input);
  root.append(wrap);
  return { wrap, input };
}

describe('odak sürekliliği yedeği', () => {
  it('yeniden kurulan alanda odak ve seçim geri gelir', () => {
    const root = document.createElement('div');
    document.body.append(root);
    const old = field(root, 'merhaba dünya');
    old.input.focus();
    old.input.setSelectionRange(2, 7);
    const snap = snapshotFocus(document.activeElement);
    expect(snap?.key).toBe('not');

    old.wrap.remove();
    const rebuilt = field(root, 'merhaba dünya');
    expect(restoreFocus(root, snap)).toBe(true);
    expect(document.activeElement).toBe(rebuilt.input);
    expect([rebuilt.input.selectionStart, rebuilt.input.selectionEnd]).toEqual([2, 7]);
  });

  it('öğe yerinde duruyorsa hiçbir şey yapmaz', () => {
    const root = document.createElement('div');
    document.body.append(root);
    const { input } = field(root, 'a');
    input.focus();
    expect(restoreFocus(root, snapshotFocus(input))).toBe(false);
  });

  it('anahtarı olmayan öğe için geri yükleme yapılmaz', () => {
    const root = document.createElement('div');
    document.body.append(root);
    const button = document.createElement('button');
    root.append(button);
    const snap = snapshotFocus(button);
    button.remove();
    expect(restoreFocus(root, snap)).toBe(false);
  });

  it('kimliği aynı olan yeni öğeye odak döner', () => {
    const root = document.createElement('div');
    document.body.append(root);
    const a = document.createElement('button');
    a.id = 'kaydet';
    root.append(a);
    const snap = snapshotFocus(a);
    a.remove();
    const b = document.createElement('button');
    b.id = 'kaydet';
    root.append(b);
    expect(restoreFocus(root, snap)).toBe(true);
    expect(document.activeElement).toBe(b);
  });

  // AJA-5166: a disabled element does not take focus. The caller must learn that and try its own target.
  it('yeni öğe devre dışıysa odak geçmez ve sonuç olumsuz döner', () => {
    const root = document.createElement('div');
    document.body.append(root);
    const a = document.createElement('button');
    a.id = 'kaydet';
    root.append(a);
    a.focus();
    const snap = snapshotFocus(a);
    a.remove();
    const b = document.createElement('button');
    b.id = 'kaydet';
    b.disabled = true;
    root.append(b);
    expect(restoreFocus(root, snap)).toBe(false);
    expect(document.activeElement).not.toBe(b);
  });

  // AJA-5204: a backward selection keeps its direction after the fallback restore.
  it('geriye doğru seçimin yönü geri yüklemede korunur', () => {
    const root = document.createElement('div');
    document.body.append(root);
    const old = field(root, 'merhaba dünya');
    old.input.focus();
    old.input.setSelectionRange(2, 7, 'backward');
    const snap = snapshotFocus(document.activeElement);

    old.wrap.remove();
    const rebuilt = field(root, 'merhaba dünya');
    expect(restoreFocus(root, snap)).toBe(true);
    expect([rebuilt.input.selectionStart, rebuilt.input.selectionEnd]).toEqual([2, 7]);
    expect(rebuilt.input.selectionDirection).toBe('backward');
  });

  // AJA-5204: a link that only carries the focus key gets focus back.
  it('yalnız odak anahtarı taşıyan bağlantıya odak döner', () => {
    const root = document.createElement('div');
    document.body.append(root);
    const link = (): HTMLAnchorElement => {
      const a = document.createElement('a');
      a.href = '/yardim/';
      a.textContent = 'Yardım';
      a.setAttribute(FOCUS_KEY_ATTR, 'yardim');
      root.append(a);
      return a;
    };
    const old = link();
    old.focus();
    const snap = snapshotFocus(document.activeElement);
    expect(snap?.key).toBe('yardim');

    old.remove();
    const rebuilt = link();
    expect(restoreFocus(root, snap)).toBe(true);
    expect(document.activeElement).toBe(rebuilt);
  });

  // AJA-5204 /review: a help link before the input inside the keyed wrapper must not take focus.
  it('kapsayıcıda girişten önce bağlantı olsa da odak ve seçim girişe döner', () => {
    const root = document.createElement('div');
    document.body.append(root);
    const build = () => {
      const { wrap, input } = field(root, 'merhaba dünya');
      const help = document.createElement('a');
      help.href = '/yardim/';
      help.textContent = 'Yardım';
      wrap.prepend(help);
      return { wrap, input };
    };
    const old = build();
    old.input.focus();
    old.input.setSelectionRange(2, 7, 'backward');
    const snap = snapshotFocus(document.activeElement);

    old.wrap.remove();
    const rebuilt = build();
    expect(restoreFocus(root, snap)).toBe(true);
    expect(document.activeElement).toBe(rebuilt.input);
    expect([rebuilt.input.selectionStart, rebuilt.input.selectionEnd]).toEqual([2, 7]);
    expect(rebuilt.input.selectionDirection).toBe('backward');
  });

  // AJA-5204 /review: a help link with tabindex="0" before the input must not take focus either.
  it('kapsayıcıda girişten önce tabindex="0" taşıyan bağlantı olsa da odak ve seçim girişe döner', () => {
    const root = document.createElement('div');
    document.body.append(root);
    const build = () => {
      const { wrap, input } = field(root, 'merhaba dünya');
      const help = document.createElement('a');
      help.href = '/yardim/';
      help.tabIndex = 0;
      help.textContent = 'Yardım';
      wrap.prepend(help);
      return { wrap, input };
    };
    const old = build();
    old.input.focus();
    old.input.setSelectionRange(2, 7, 'backward');
    const snap = snapshotFocus(document.activeElement);

    old.wrap.remove();
    const rebuilt = build();
    expect(rebuilt.wrap.querySelector('a')?.getAttribute('tabindex')).toBe('0');
    expect(restoreFocus(root, snap)).toBe(true);
    expect(document.activeElement).toBe(rebuilt.input);
    expect([rebuilt.input.selectionStart, rebuilt.input.selectionEnd]).toEqual([2, 7]);
    expect(rebuilt.input.selectionDirection).toBe('backward');
  });

  // AJA-5204: a selection snapshot on a target without a range only moves focus.
  it('seçim kaydı olan alan düğme olarak kurulursa yalnız odak döner', () => {
    const root = document.createElement('div');
    document.body.append(root);
    const old = field(root, 'merhaba');
    old.input.focus();
    old.input.setSelectionRange(1, 3);
    const snap = snapshotFocus(document.activeElement);
    old.wrap.remove();
    const button = document.createElement('button');
    button.setAttribute(FOCUS_KEY_ATTR, 'not');
    root.append(button);
    expect(restoreFocus(root, snap)).toBe(true);
    expect(document.activeElement).toBe(button);
  });
  // AJA-5204: the id fallback never picks a link. Only a link with the key itself gets focus back.
  it('yalnız kimliği aynı olan bağlantıya odak dönmez', () => {
    const root = document.createElement('div');
    document.body.append(root);
    const old = document.createElement('a');
    old.id = 'yardim';
    old.href = '/yardim/';
    root.append(old);
    old.focus();
    const snap = snapshotFocus(document.activeElement);
    expect(snap?.key).toBe('yardim');
    old.remove();
    const rebuilt = document.createElement('a');
    rebuilt.id = 'yardim';
    rebuilt.href = '/yardim/';
    root.append(rebuilt);
    expect(restoreFocus(root, snap)).toBe(false);
    expect(document.activeElement).not.toBe(rebuilt);
  });
});
