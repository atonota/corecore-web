import { WarningCircle } from '@phosphor-icons/react';
import { useEffect, useState, type ComponentType } from 'react';

import { useMessage } from '@/app/locale';

import type { ModuleScreen } from '../view-data';
import { loadModuleScreen, ScreenDigestError } from './load';

type State =
  | { kind: 'ready'; key: string; Screen: ComponentType }
  | { kind: 'failed'; key: string; digest: boolean };

/** A module screen from the manifest (CW-P80). The file loads when this page mounts. */
export function ModuleScreenPage({ screen }: { screen: ModuleScreen }) {
  const m = useMessage();
  const { file, sha256 } = screen;
  const key = `${file}#${sha256}`;
  const [loaded, setLoaded] = useState<State | null>(null);
  useEffect(() => {
    const ctrl = new AbortController();
    const done = (next: State) => !ctrl.signal.aborted && setLoaded(next);
    loadModuleScreen({ file, sha256 }, ctrl.signal).then(
      (Screen) => done({ kind: 'ready', key, Screen }),
      (error: unknown) => done({ kind: 'failed', key, digest: error instanceof ScreenDigestError }),
    );
    return () => ctrl.abort();
  }, [file, sha256, key]);
  // A result of another file is not shown; the new file is still loading.
  const state = loaded?.key === key ? loaded : null;
  if (state?.kind === 'ready') return <state.Screen />;
  return (
    <div className="shell-page">
      <div className="shell-body">
        {!state ? (
          <p role="status">{m('shell.moduleScreen.loading')}</p>
        ) : (
          <div className="shell-hd-err" role="alert">
            <WarningCircle aria-hidden="true" />
            <span>
              {m(state.digest ? 'shell.moduleScreen.digestMismatch' : 'shell.page.loadErrorText')}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
