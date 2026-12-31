// CW-P80 (2/4): the screen file loads only when the page opens and runs only if its SHA-256 digest matches.
import { render, screen } from '@testing-library/react';
import { Button } from 'antd';
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LanguageProvider } from '@/app/locale';

import { ModuleScreenPage } from './module-screen/ModuleScreenPage';

const SOURCE = `export default (host) => {
  globalThis.__cwP80Host = host;
  return () => host.React.createElement(host.antd.Button, null, 'Module report');
};`;

const sha256 = async (text: string) =>
  Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))),
    (b) => b.toString(16).padStart(2, '0'),
  ).join('');

const SCREEN = { app: 'sample', id: 'reports', title: 'Reports', route: '/sample/reports' };
const FILE = '/assets/sample/screens/reports.js';
const seenHost = () =>
  (globalThis as { __cwP80Host?: { React: unknown; antd: { Button: unknown } } }).__cwP80Host;

function serve(body: string) {
  const fetchMock = vi.fn(async () => new Response(body, { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const open = (sha: string) =>
  render(
    <LanguageProvider initialLanguage="en">
      <ModuleScreenPage screen={{ ...SCREEN, file: FILE, version: '1.0.0', sha256: sha }} />
    </LanguageProvider>,
  );

afterEach(() => {
  vi.unstubAllGlobals();
  delete (globalThis as { __cwP80Host?: unknown }).__cwP80Host;
});

describe('CW-P80 module screen file', () => {
  it('downloads the file when the page opens and runs it with the panel React and antd', async () => {
    const fetchMock = serve(SOURCE);
    const sha = await sha256(SOURCE);
    expect(fetchMock).not.toHaveBeenCalled();
    open(sha);
    expect(await screen.findByRole('button', { name: 'Module report' })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      FILE,
      expect.objectContaining({ credentials: 'same-origin' }),
    );
    expect(seenHost()?.React).toBe(React);
    expect(seenHost()?.antd.Button).toBe(Button);
  });

  it('CW-P80-C does not run a file whose digest does not match and shows a short note', async () => {
    serve(SOURCE);
    open(await sha256('another file'));
    expect(
      await screen.findByText('This screen failed its safety check, so it was not opened.'),
    ).toBeInTheDocument();
    expect(seenHost()).toBeUndefined();
    expect(screen.queryByRole('button', { name: 'Module report' })).not.toBeInTheDocument();
  });
});
