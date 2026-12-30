// Height measurement box of the growing text fields (`rc-textarea`, used by antd and Ant Design X).
// The library adds one hidden `<textarea name="hiddenTextarea">` to the page and copies the field's
// style to it with `setAttribute('style', ...)`. The live policy (CSP `style-src`) blocks inline style
// attributes. Then the box is visible at the end of the page, takes focus and measures a wrong height.
// The same text written through the style object (CSSOM) is allowed. Only this box is redirected.

const MEASURE_BOX = 'hiddenTextarea';

/** Call it before the first render. The call can be repeated. Other elements keep the native method. */
export function installTextareaMeasureStyle(): void {
  const proto = globalThis.HTMLTextAreaElement?.prototype;
  if (!proto || Object.hasOwn(proto, 'setAttribute')) return;
  proto.setAttribute = function setMeasureStyle(name: string, value: string) {
    if (name === 'style' && this.name === MEASURE_BOX) this.style.cssText = value;
    else Element.prototype.setAttribute.call(this, name, value);
  };
}
