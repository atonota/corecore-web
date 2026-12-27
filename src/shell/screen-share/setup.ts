// CW-P41: the share setting and the channel the shell uses.
//
// The setting is `VITE_SCREEN_SHARE`. It is off unless the value is exactly `on`.
// The production channel is the Hocuspocus server. It is not set up yet, so a production build
// has no channel and shares nothing even with the setting on. The e2e build uses the memory
// channel and exposes it to tests as `window.__cwScreenShare`. No live system is contacted.

import {
  createMemoryShareChannel,
  type MemoryShareChannel,
  type ScreenShareChannel,
} from './channel';
import { createSupportSession, type SupportSession } from './session';

export interface ScreenShareSetup {
  session: SupportSession;
  openChannel: () => ScreenShareChannel;
}

/** The e2e test hook. Only the e2e build installs it. */
export interface ScreenShareTestHook {
  session: SupportSession;
  /** Every memory channel opened so far, oldest first. */
  channels: MemoryShareChannel[];
}

export interface ScreenShareEnv {
  MODE: string;
  VITE_SCREEN_SHARE?: string | undefined;
}

export function screenShareEnabled(env: ScreenShareEnv): boolean {
  return env.VITE_SCREEN_SHARE === 'on';
}

export function createScreenShareSetup(
  env: ScreenShareEnv,
  target: { __cwScreenShare?: ScreenShareTestHook } = globalThis as never,
): ScreenShareSetup | null {
  if (!screenShareEnabled(env)) return null;
  // The Hocuspocus channel is added here once the DevOps owner sets up the server.
  if (env.MODE !== 'e2e') return null;
  const session = createSupportSession();
  const hook: ScreenShareTestHook = { session, channels: [] };
  target.__cwScreenShare = hook;
  return {
    session,
    openChannel: () => {
      const channel = createMemoryShareChannel();
      hook.channels.push(channel);
      return channel;
    },
  };
}
