import { createContext, useContext } from 'react';

/** Topic of the help panel. It can be a page or a single field. */
export type HelpTarget =
  | { kind: 'page' }
  | {
      kind: 'field';
      /** Field name shown on screen. Screen readers announce the marker with this name. */
      label: string;
      fieldname: string;
      /** Frappe field description. The panel shows it when there is no server help. */
      description?: string | null | undefined;
      /** Doctype of the field. If present, the panel reads the field help from the server (G-138). */
      doctype?: string | undefined;
    }
  | {
      kind: 'component';
      /** Component name shown on screen. Screen readers announce the marker with this name. */
      label: string;
      /** Component ID in the help record. Example: `record-form`. */
      componentId: string;
    };

export interface HelpApi {
  /** Is self-service support mode on? */
  selfHelp: boolean;
  /** Opens the panel. `trigger` is the element that opened it; focus returns to it when the panel closes. */
  open: (target: HelpTarget, trigger: HTMLElement | null) => void;
}

export const HelpContext = createContext<HelpApi | null>(null);

/**
 * Doctype for the field markers. The record view provides it.
 * A field marker uses this value to request the field help from the server.
 */
export const HelpDoctype = createContext<string | undefined>(undefined);

export const useHelpDoctype = () => useContext(HelpDoctype);

/** Outside the shell (for example a component demo page) there is no context and no marker is drawn. */
export const useHelp = () => useContext(HelpContext);

/** Browser storage key of the support mode preference. */
export const SELF_HELP_KEY = 'atonota.shell.selfHelp';

export function readSelfHelp(): boolean {
  try {
    return window.localStorage.getItem(SELF_HELP_KEY) === 'on';
  } catch {
    return false;
  }
}

export function writeSelfHelp(on: boolean) {
  try {
    window.localStorage.setItem(SELF_HELP_KEY, on ? 'on' : 'off');
  } catch {
    // The browser does not allow storage. The preference lasts only for this session.
  }
}
