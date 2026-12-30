// Panel coverage page (CW-P157, VIEW-20). Administration > Panel coverage.
// It shows the core and external package matrices apart, and the gaps first.
// The data comes only from the manifest, the boot data and the definition endpoint. No record data.
import { Button } from 'antd';
import { useCallback, useRef, useState } from 'react';

import { useFormat } from '@/app/locale';

import { useModule } from '../context';
import { failureKind, useRead } from '../data';
import { ModuleFrame, ResourceView, Section } from '../shared';
import { coverageGaps, type CoverageMatrix, type CoverageRow } from './coverage';
import { useCoverageCopy } from './coverage-messages';

type Copy = ReturnType<typeof useCoverageCopy>;

interface RowsProps {
  label: string;
  rows: CoverageRow[];
  /** Rows of the core. They show the word for the core, not the app name the server sends. */
  core: ReadonlySet<CoverageRow>;
  empty: string;
  copy: Copy;
}

function Rows({ label, rows, core, empty, copy }: RowsProps) {
  if (rows.length === 0) return <p>{empty}</p>;
  return (
    <ul className="module-records" aria-label={label}>
      {rows.map((row, index) => (
        // A menu may hold the same target twice, so the id alone is not unique.
        <li
          key={`${row.owner}:${row.kind}:${row.id}:${index}`}
          className="module-record coverage-row"
        >
          <div>
            <strong>{row.title}</strong>
            <div>
              {core.has(row) ? copy.core : row.owner} · {copy.kind[row.kind]}
              {row.group && ` · ${row.group}`}
            </div>
          </div>
          <div>{copy.status[row.status]}</div>
        </li>
      ))}
    </ul>
  );
}

function Matrix({ matrix, copy }: { matrix: CoverageMatrix; copy: Copy }) {
  const format = useFormat();
  const { core, external, menuCut } = matrix;
  const coreRows = new Set(core);
  const all = [...core, ...external];
  const untested = all.filter((r) => r.status === 'untested').length;
  // Full coverage is claimed only when every allowed path was tested.
  const summary = menuCut
    ? `${copy.menuCut} ${copy.menuCutReason}`
    : all.length === 0
      ? copy.empty
      : untested > 0
        ? copy.noKnownGaps
        : all.some((r) => r.status === 'covered')
          ? copy.noGaps
          : copy.noneAllowed;
  const gaps = coverageGaps(matrix);
  const empty = menuCut ? copy.menuCut : copy.empty;
  return (
    <>
      <Section title={copy.gaps}>
        {menuCut && gaps.length > 0 && <p>{summary}</p>}
        <Rows label={copy.gaps} rows={gaps} core={coreRows} empty={summary} copy={copy} />
        {untested > 0 && <p>{copy.untested(untested, format.number(untested))}</p>}
      </Section>
      <Section title={copy.core}>
        <Rows label={copy.core} rows={core} core={coreRows} empty={empty} copy={copy} />
      </Section>
      <Section title={copy.external}>
        <Rows label={copy.external} rows={external} core={coreRows} empty={empty} copy={copy} />
      </Section>
    </>
  );
}

export default function CoveragePage() {
  const copy = useCoverageCopy();
  const env = useModule();
  const loadClient = env?.client?.appModules;
  const scope = JSON.stringify([env?.tenant, env?.user]);
  // The last result stays on the page while a new measurement runs and after it fails.
  const [last, setLast] = useState<{ scope: string; matrix: CoverageMatrix }>();
  const load = useCallback(
    async (signal: AbortSignal) => {
      try {
        const client = await loadClient?.();
        if (!client?.measureCoverage) throw new Error('unavailable');
        const matrix = await client.measureCoverage({ signal });
        if (!signal.aborted) setLast({ scope, matrix });
      } catch (error) {
        // A person who lost the permission or the session no longer sees the old result.
        const refused = ['forbidden', 'expired'].includes(failureKind(error));
        if (refused && !signal.aborted) setLast(undefined);
        throw error;
      }
    },
    [loadClient, scope],
  );
  const { state, refresh } = useRead(loadClient ? load : null, 'panel-coverage');
  const matrix = last?.scope === scope ? last.matrix : undefined;
  const pending = state.status === 'loading';
  const button = useRef<HTMLButtonElement>(null);
  const [repeated, setRepeated] = useState(false);
  const measureAgain = () => {
    if (pending) return;
    setRepeated(true);
    refresh();
  };
  // Without a result, `ResourceView` has the text for the loading and the failure.
  const notice =
    !matrix || !repeated
      ? ''
      : pending
        ? copy.refreshing
        : state.status === 'ready'
          ? copy.refreshed
          : copy.stale;
  return (
    <ModuleFrame
      title={copy.title}
      headerAction={
        // The button stays in every state, so the focus never falls to the page.
        loadClient ? (
          <div className="coverage-action">
            <Button
              ref={button}
              className="coverage-refresh"
              aria-disabled={pending}
              onClick={measureAgain}
            >
              {copy.refresh}
            </Button>
            <p role="status" className="coverage-notice">
              {notice}
            </p>
          </div>
        ) : undefined
      }
    >
      <p>{copy.intro}</p>
      {!(pending && matrix) && (
        <ResourceView
          state={state}
          retry={() => {
            // The retry button leaves the page, so the focus moves first.
            button.current?.focus();
            measureAgain();
          }}
        >
          {() => null}
        </ResourceView>
      )}
      {matrix && <Matrix matrix={matrix} copy={copy} />}
    </ModuleFrame>
  );
}
