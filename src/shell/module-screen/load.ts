/**
 * Loads a module screen file (CW-P80, CC-P404). The panel fetches the file only when the page opens.
 * The bytes run only if their SHA-256 digest equals the manifest's `sha256`.
 * The verified bytes themselves are imported, so the file cannot change between check and run.
 * The file's default export is a factory: `(host) => Component`. The panel gives React and antd
 * in `host`; the module does not load a second React.
 */
import { Alert, Button, Empty, Flex, Space, Spin, Typography } from 'antd';
import * as React from 'react';
import type { ComponentType } from 'react';

import { Select } from '@/components/controls';

import type { ModuleScreen } from '../view-data';

/** React and the shared components. `Select` is the panel's branded antd `Select`. */
export const screenHost = Object.freeze({
  React,
  antd: Object.freeze({ Alert, Button, Empty, Flex, Select, Space, Spin, Typography }),
});
export type ScreenHost = typeof screenHost;

/** The file does not match the digest of the manifest. The screen does not run. */
export class ScreenDigestError extends Error {
  override name = 'ScreenDigestError';
}

const hex = (digest: ArrayBuffer) =>
  Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');

function base64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export async function loadModuleScreen(
  screen: Pick<ModuleScreen, 'file' | 'sha256'>,
  signal?: AbortSignal,
): Promise<ComponentType> {
  const response = await fetch(screen.file, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...(signal ? { signal } : {}),
  });
  if (!response.ok) throw new Error(`Screen file answered ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (hex(await crypto.subtle.digest('SHA-256', bytes)) !== screen.sha256)
    throw new ScreenDigestError(screen.file);
  const mod = (await import(/* @vite-ignore */ `data:text/javascript;base64,${base64(bytes)}`)) as {
    default?: unknown;
  };
  const Screen: unknown =
    typeof mod.default === 'function'
      ? (mod.default as (h: ScreenHost) => unknown)(screenHost)
      : null;
  if (typeof Screen !== 'function') throw new Error('Screen file gives no component');
  return Screen as ComponentType;
}
