import { lazy, Suspense, useState } from 'react';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';

import { collectionRoutes, lazyRoutes } from './routes';
import { createScreenShareSetup, ScreenShareProvider, type ScreenShareSetup } from './screen-share';
import { buildShellRoutes } from './shellRoutes';
import type { ShellViewData } from './view-data';
import { ViewDataProvider } from './view-data';
import './shell.css';

let router: ReturnType<typeof createBrowserRouter> | undefined;
// CW-P41: the support share. `null` while the `VITE_SCREEN_SHARE` setting is off (the default).
let share: ScreenShareSetup | null | undefined;
// CW-P40: the support access band. The setting is a build-time constant, so a build with the
// setting off (the default) has no band chunk and no Press support paths.
const SupportAccess =
  import.meta.env.VITE_SUPPORT_ACCESS === 'on'
    ? lazy(() => import('./support-access/LiveSupportAccess'))
    : null;

/**
 * The whole shell. `src/app/App.tsx` renders it inside the providers.
 * `viewData` is the views' data connection. The app entry sets it up with the API.
 * The router is created once at module level.
 * The router runs on the build's base path: `/panel` in production, the root path locally.
 */
export function ShellApp({ viewData = null }: { viewData?: ShellViewData | null }) {
  // `/panel/` -> `/panel`; the root path has no basename. The rule matches `src/app/base-path.ts`.
  // The helper is not imported here: it would create a separate small chunk between the shell and entry chunks.
  const basename = import.meta.env.BASE_URL.replace(/\/+$/, '') || undefined;
  router ??= createBrowserRouter(
    buildShellRoutes(lazyRoutes, collectionRoutes),
    basename ? { basename } : undefined,
  );
  share ??= createScreenShareSetup({
    MODE: import.meta.env.MODE,
    VITE_SCREEN_SHARE: import.meta.env.VITE_SCREEN_SHARE,
  });
  // True once the support access indicator drives the share. The share's own band then hides.
  const [supportDrives, setSupportDrives] = useState(false);
  const app = (
    <>
      {SupportAccess && (
        <Suspense fallback={null}>
          <SupportAccess session={share?.session} onDrive={() => setSupportDrives(true)} />
        </Suspense>
      )}
      <RouterProvider router={router} />
    </>
  );
  return (
    <ViewDataProvider value={viewData}>
      {share ? (
        <ScreenShareProvider
          enabled
          session={share.session}
          openChannel={share.openChannel}
          showBar={!supportDrives}
        >
          {app}
        </ScreenShareProvider>
      ) : (
        app
      )}
    </ViewDataProvider>
  );
}
