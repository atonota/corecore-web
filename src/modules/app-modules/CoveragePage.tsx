// Panel coverage page (CW-P157, VIEW-20). Administration > Panel coverage.
// It shows the core and external package matrices apart, and the gaps first.
// The data comes only from the manifest, the boot data and the definition endpoint. No record data.
import { Button } from 'antd';
import { useCallback, useRef, useState } from 'react';

import { foldCode, useFormat } from '@/app/locale';

import { useModule } from '../context';
import { failureKind, useRead } from '../data';
import { ModuleFrame, ResourceView, Section } from '../shared';
import { coverageGaps, type CoverageMatrix, type CoverageRow } from './coverage';
import { useCoverageCopy } from './coverage-messages';

type Copy = ReturnType<typeof useCoverageCopy>;

function hasReadableName(row: CoverageRow, text: string) {
  const name = text.trim();
  const key = foldCode(name);
  const owner = foldCode(row.owner);
  if (!name || key === owner) return false;

  // Başlık da paket kodu olabilir. Bağlantı, e-posta ve tireli sözcükleri koru.
  const codePath = /^[a-z_]\w*(?:\.[a-z_]\w*)*$/.test(key);
  if (codePath && !key.startsWith('www.') && /[_.]/.test(key)) return false;

  // Menü kimliği grup ve hedefi içerir. Başlık yoksa bu iki ad da ekrana gelebilir.
  const id = foldCode(row.id);
  const fromMenu = row.kind === 'menu' && (id.startsWith(`${key}/`) || id.endsWith(`/${key}`));
  if (id !== key && !fromMenu) return true;
  if (fromMenu && key.startsWith(`${owner}-`) && /^[\w-]+$/.test(key)) return false;

  // "Notlar" ve "Örnek Çalışma Alanı" gibi okunur adlar kimlikle aynı olabilir.
  return row.kind !== 'action' && !/^[a-z0-9]\w*$/.test(name);
}

// İki listede de aynı numaraları göster. Ölçümde kullanılan kimlikleri koru.
function rowNames(matrix: CoverageMatrix, copy: Copy, formatNumber: (value: number) => string) {
  const packages = new Map<string, string>();
  for (const { owner } of matrix.external) {
    if (!packages.has(owner)) {
      packages.set(owner, copy.packageName(formatNumber(packages.size + 1)));
    }
  }
  const counts = new Map<CoverageRow['kind'], number>();
  const unnamed = new Map<CoverageRow, string>();
  for (const row of [...matrix.core, ...matrix.external]) {
    if (row.kind === 'module' || hasReadableName(row, row.title)) continue;
    const next = (counts.get(row.kind) ?? 0) + 1;
    counts.set(row.kind, next);
    unnamed.set(row, `${copy.kind[row.kind]} ${formatNumber(next)}`);
  }
  return (row: CoverageRow) => {
    const owner = packages.get(row.owner) ?? copy.core;
    const kind = copy.kind[row.kind];
    if (row.kind === 'module') return { title: owner, detail: kind };
    const fallback = unnamed.get(row);
    return {
      title: fallback ?? row.title,
      detail: fallback ? owner : `${owner} · ${kind}`,
    };
  };
}

interface RowsProps {
  label: string;
  rows: CoverageRow[];
  names: ReturnType<typeof rowNames>;
  empty: string;
  copy: Copy;
}

function Rows({ label, rows, names, empty, copy }: RowsProps) {
  if (rows.length === 0) return <p>{empty}</p>;
  return (
    <ul className="module-records" aria-label={label}>
      {rows.map((row, index) => {
        const { title, detail } = names(row);
        return (
          // A menu may hold the same target twice, so the id alone is not unique.
          <li
            key={`${row.owner}:${row.kind}:${row.id}:${index}`}
            className="module-record coverage-row"
          >
            <div>
              <strong>{title}</strong>
              <div>
                {detail}
                {row.group && hasReadableName(row, row.group) && ` · ${row.group}`}
              </div>
            </div>
            <div>{copy.status[row.status]}</div>
          </li>
        );
      })}
    </ul>
  );
}

function Matrix({ matrix, copy }: { matrix: CoverageMatrix; copy: Copy }) {
  const format = useFormat();
  const { core, external, menuCut } = matrix;
  const names = rowNames(matrix, copy, format.number);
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
        <Rows label={copy.gaps} rows={gaps} names={names} empty={summary} copy={copy} />
        {untested > 0 && <p>{copy.untested(untested, format.number(untested))}</p>}
      </Section>
      <Section title={copy.core}>
        <Rows label={copy.core} rows={core} names={names} empty={empty} copy={copy} />
      </Section>
      <Section title={copy.external}>
        <Rows label={copy.external} rows={external} names={names} empty={empty} copy={copy} />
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
