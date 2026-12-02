/**
 * Address contract (RE-9). All addresses are generated here.
 * The route registry is in `routes.ts`.
 */
import { LEAVE_PATHS } from '@/modules/registry';

import type { ViewType } from './tokens';

export const routePaths = {
  home: '/',
  assistant: '/asistan',
  collection: '/:module/:doctype',
  record: '/:module/:doctype/:name',
  agent: '/ajanlar/:id',
} as const;

export const routes = {
  home: () => '/',
  assistant: () => '/asistan',
  collection: (module: string, doctype: string, view?: ViewType) =>
    `/${encodeURIComponent(module)}/${encodeURIComponent(doctype)}${
      view && view !== 'table' ? `?gorunum=${view}` : ''
    }`,
  record: (module: string, doctype: string, name: string) =>
    `/${encodeURIComponent(module)}/${encodeURIComponent(doctype)}/${encodeURIComponent(name)}`,
  agent: (id: string) => `/ajanlar/${encodeURIComponent(id)}`,
  /**
   * Address of "Yeni izin talebi" (new leave request). The home page button and the menu link use it.
   * The target is the leave request form (AJA-4346). Source: `LEAVE_PATHS` in `src/modules/registry.ts`.
   */
  newLeave: (): string => LEAVE_PATHS.create,
};

/** Address parameters. */
export const queryKeys = {
  view: 'gorunum',
  /** Forces a sample data state. Read only on sample pages. */
  demoState: 'durum',
  search: 'ara',
} as const;
