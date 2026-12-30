/**
 * Page gate information (G-94, G-169). The shell asks the server for read permission for the menu.
 * The module page reads the same information from this context. So the menu and page share one rule.
 * Without the context the gate is not applied. Example: a unit test without the shell.
 */
import { createContext, useContext } from 'react';

import type { ShellProduct } from './products';

export interface ShellAccess {
  /** The server has responded, or permission information will never arrive. */
  ready: boolean;
  /**
   * The invoices permission comes from the billing service (CW-P34). `off`: the live setting is off, so nobody
   * is asked. `pending`: no answer yet. `failed`: the check did not finish, so nobody is refused.
   * These hold only the invoices page, never the other pages.
   */
  billing?: 'off' | 'pending' | 'failed' | 'known';
  /** DocType names the user can read. */
  readable: ReadonlySet<string>;
  /** Re-reads the menu groups and permissions without reloading the page. */
  refresh?: () => void;
  /** Open workspace products, the same list as in the menu. `null` until the server answers. */
  products?: readonly ShellProduct[] | null;
  /** The last permission check failed. `readable` may be empty or stale (CW-P63). */
  failed?: boolean;
  /** The operator role check did not finish (CW-P37). Operator pages stay closed with a retry. */
  operatorFailed?: boolean;
  /** Asks the server for permission information again. */
  retry?: () => void;
}

export const ShellAccessContext = createContext<ShellAccess | null>(null);

export function useShellAccess(): ShellAccess | null {
  return useContext(ShellAccessContext);
}
