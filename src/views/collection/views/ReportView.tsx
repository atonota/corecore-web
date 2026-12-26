import { useCollectionText } from '../messages';
import { groupCounts, summaryNotice } from '../presentation';
import type { ViewProps } from '../types';
export default function ReportView({ definition, rows, summary }: ViewProps) {
  const text = useCollectionText();
  const field = definition.columns.find((item) => item.fieldname === definition.groupField);
  if (!field) return <p data-view="report">{text('collection.report.missingField')}</p>;
  const counts = groupCounts(rows, field, summary, text('collection.cell.empty'));
  const notice = summaryNotice(summary, text);
  return (
    <section data-view="report">
      <p>
        {counts.scope === 'all'
          ? text('collection.summary.allScope', { count: counts.total })
          : text('collection.report.pageScope')}
      </p>
      {notice && <p role="status">{notice}</p>}
      <ul className="collection-report">
        {counts.groups.map((group) => (
          <li key={group.key}>
            <p>{text('collection.report.group', { label: group.label, count: group.count })}</p>
            <div className="collection-track" aria-hidden="true">
              <span
                style={{ width: (counts.total ? (group.count / counts.total) * 100 : 0) + '%' }}
              />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
