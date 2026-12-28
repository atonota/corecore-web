// Panel coverage page (CW-P157, VIEW-20). Administration > Panel coverage.
// It shows the core and external package matrices apart, and the gaps first.
// The data comes only from the manifest, the boot data and the definition endpoint. No record data.
import { Button } from 'antd';
import { useCallback } from 'react';

import { useModule } from '../context';
import { useRead } from '../data';
import { ModuleFrame, ResourceView, Section } from '../shared';
import { coverageGaps, type CoverageMatrix, type CoverageRow } from './coverage';
import { useCoverageCopy } from './coverage-messages';

type Copy = ReturnType<typeof useCoverageCopy>;

function Rows({ label, rows, copy }: { label: string; rows: CoverageRow[]; copy: Copy }) {
  if (rows.length === 0) return <p>{copy.empty}</p>;
  return (
    <ul className="module-records" aria-label={label}>
      {rows.map((row) => (
        <li key={`${row.owner}:${row.kind}:${row.id}`} className="module-record">
          <div>
            <strong>{row.title}</strong>
            <div>
              {row.owner} · {copy.kind[row.kind]}
            </div>
          </div>
          <div>{copy.status[row.status]}</div>
        </li>
      ))}
    </ul>
  );
}

function Matrix({ matrix, copy }: { matrix: CoverageMatrix; copy: Copy }) {
  const gaps = coverageGaps(matrix);
  return (
    <>
      <Section title={copy.gaps}>
        {gaps.length === 0 ? (
          <p role="status">{copy.noGaps}</p>
        ) : (
          <Rows label={copy.gaps} rows={gaps} copy={copy} />
        )}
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
  const read = useRead(loadClient ? load : null, 'panel-coverage');
  return (
    <ModuleFrame
      title={copy.title}
      headerAction={
        read.state.status === 'ready' ? (
          <Button onClick={read.refresh}>{copy.refresh}</Button>
        ) : undefined
      }
    >
      <p>{copy.intro}</p>
      <ResourceView state={read.state} retry={read.refresh}>
        {(matrix) => <Matrix matrix={matrix} copy={copy} />}
      </ResourceView>
    </ModuleFrame>
  );
}
