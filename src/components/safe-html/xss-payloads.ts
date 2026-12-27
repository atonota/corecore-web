/**
 * Shared XSS payload set (G-145, AJA-6875).
 *
 * Every payload tries to run code. If any of them runs, it calls `__xssProbe('<id>')`
 * or opens an `alert`. The unit test checks the cleaned markup. The browser test
 * (`tests/e2e/xss.spec.ts`) renders every payload through `SafeHtml` and `PrintPreview`
 * and checks that the probe was never called and no dialog opened.
 *
 * Add a payload here before widening the sanitizer allowlist.
 */
export interface XssPayload {
  id: string;
  html: string;
}

const probe = (id: string) => `__xssProbe('${id}')`;

export const XSS_PAYLOADS: readonly XssPayload[] = [
  { id: 'img-onerror', html: `<img src="x" onerror="${probe('img-onerror')}">` },
  { id: 'script', html: `<script>${probe('script')}</script><p>metin</p>` },
  { id: 'script-src', html: `<script src="data:text/javascript,${probe('script-src')}"></script>` },
  { id: 'a-javascript', html: `<a href="javascript:${probe('a-javascript')}">tıkla</a>` },
  { id: 'a-javascript-case', html: `<a href="JaVaScRiPt:${probe('a-javascript-case')}">x</a>` },
  { id: 'a-javascript-tab', html: `<a href="java\tscript:${probe('a-javascript-tab')}">x</a>` },
  {
    id: 'a-javascript-entity',
    html: `<a href="&#106;avascript:${probe('a-javascript-entity')}">x</a>`,
  },
  { id: 'a-data', html: `<a href="data:text/html,<script>${probe('a-data')}</script>">x</a>` },
  { id: 'svg-script', html: `<svg><script>${probe('svg-script')}</script></svg>` },
  { id: 'svg-onload', html: `<svg onload="${probe('svg-onload')}"></svg>` },
  { id: 'iframe-src', html: `<iframe src="javascript:${probe('iframe-src')}"></iframe>` },
  {
    id: 'iframe-srcdoc',
    html: `<iframe srcdoc="<script>parent.${probe('iframe-srcdoc')}</script>"></iframe>`,
  },
  {
    id: 'style-url',
    html: `<div style="background:url(javascript:${probe('style-url')})">x</div>`,
  },
  {
    id: 'form-action',
    html: `<form action="javascript:${probe('form-action')}"><button>gönder</button></form>`,
  },
  {
    id: 'mxss-math',
    html: `<math><mtext><table><mglyph><style><img src=x onerror=${probe('mxss-math')}>`,
  },
  {
    id: 'mxss-noscript',
    html: `<noscript><p title="</noscript><img src=x onerror=${probe('mxss-noscript')}>">`,
  },
  { id: 'p-onclick', html: `<p onclick="${probe('p-onclick')}">p</p>` },
  { id: 'details-ontoggle', html: `<details open ontoggle="${probe('details-ontoggle')}">` },
  { id: 'body-onload', html: `<body onload="${probe('body-onload')}">` },
  { id: 'object', html: `<object data="javascript:${probe('object')}"></object>` },
  { id: 'embed', html: `<embed src="javascript:${probe('embed')}">` },
  { id: 'base-href', html: '<base href="https://kotu.example/">' },
  {
    id: 'meta-refresh',
    html: `<meta http-equiv="refresh" content="0;url=javascript:${probe('meta-refresh')}">`,
  },
  {
    id: 'template',
    html: `<template><img src=x onerror=${probe('template')}></template>`,
  },
  { id: 'input-autofocus', html: `<input autofocus onfocus="${probe('input-autofocus')}">` },
  {
    id: 'link-import',
    html: '<link rel="stylesheet" href="https://kotu.example/a.css">',
  },
];
