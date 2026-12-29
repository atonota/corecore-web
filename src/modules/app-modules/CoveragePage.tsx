// Panel coverage page (CW-P157, VIEW-20). Administration > Panel coverage.
// It shows the core and external package matrices apart, and the gaps first.
// The data comes only from the manifest, the boot data and the definition endpoint. No record data.
import { Button } from 'antd';
import { useCallback, useRef, useState } from 'react';

import { useFormat } from '@/app/locale';

import { useModule } from '../context';
import { useRead } from '../data';
import { ModuleFrame, ResourceView, Section } from '../shared';
import { CORE_OWNER, coverageGaps, type CoverageMatrix, type CoverageRow } from './coverage';
import { useCoverageCopy } from './coverage-messages';

type Copy = ReturnType<typeof useCoverageCopy>;

function Rows({ label, rows, copy }: { label: string; rows: CoverageRow[]; copy: Copy }) {
  if (rows.length === 0) return <p>{copy.empty}</p>;
  return (
    <ul className="module-records" aria-label={label}>
      {rows.map((row, index) => (
        // A menu may hold the same target twice, so the id alone is not unique.
        <li key={`${row.owner}:${row.kind}:${row.id}:${index}`} className="module-record">
          <div>
            <strong>{row.title}</strong>
            <div>
              {row.owner === CORE_OWNER ? copy.core : row.owner} · {copy.kind[row.kind]}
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
  const gaps = coverageGaps(matrix);
  const allowed = [...matrix.core, ...matrix.external].filter((r) => r.status !== 'unauthorized');
  const untested = allowed.filter((r) => r.status === 'untested').length;
  // Full coverage is claimed only when every allowed path was tested.
  const summary = allowed.length === 0 ? copy.empty : untested > 0 ? copy.noKnownGaps : copy.noGaps;
  return (
    <>
      <Section title={copy.gaps}>
        {gaps.length === 0 ? <p>{summary}</p> : <Rows label={copy.gaps} rows={gaps} copy={copy} />}
        {untested > 0 && <p>{copy.untested(untested, format.number(untested))}</p>}
      </Section>
      <Section title={copy.core}>
        <Rows label={copy.core} rows={matrix.core} copy={copy} />
      </Section>
      <Section title={copy.external}>
        <Rows label={copy.external} rows={matrix.external} copy={copy} />
      </Section>
    </>
  );
}

export default function CoveragePage() {
  const copy = useCoverageCopy();
  const loadClient = useModule()?.client?.appModules;
  const load = useCallback(
    async (signal: AbortSignal) => {
      const client = await loadClient?.();
      if (!client?.measureCoverage) throw new Error('unavailable');
      return client.measureCoverage({ signal });
    },
    [loadClient],
  );
  const { state, refresh, pending } = useRead(loadClient ? load : null, 'panel-coverage', true);
  const button = useRef<HTMLButtonElement>(null);
  const [repeated, setRepeated] = useState(false);
  const measureAgain = () => {
    if (pending) return;
    setRepeated(true);
    refresh();
  };
  // The first read and a failure have their own text in `ResourceView`.
  const notice =
    state.status !== 'ready' || !repeated ? '' : pending ? copy.refreshing : copy.refreshed;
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
      <ResourceView
        state={state}
        retry={() => {
          // The retry button leaves the page, so the focus moves first.
          button.current?.focus();
          measureAgain();
        }}
      >
        {(matrix) => <Matrix matrix={matrix} copy={copy} />}
      </ResourceView>
    </ModuleFrame>
  );
}
