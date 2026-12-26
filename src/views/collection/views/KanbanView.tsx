import { useCollectionText } from '../messages';
import { groupRows } from '../presentation';
import type { ViewProps } from '../types';
export default function KanbanView({ definition, rows }: ViewProps) {
  const text = useCollectionText();
  const field = definition.columns.find((item) => item.fieldname === definition.groupField);
  if (!field) return <p data-view="kanban">{text('collection.views.missingGroupField')}</p>;
  return (
    <section data-view="kanban">
      <p>{text('collection.kanban.intro')}</p>
      <div className="collection-board">
        {groupRows(rows, field, text('collection.cell.empty')).map((group) => (
          <section className="collection-lane" key={group.key}>
            <h2>
              {text('collection.kanban.lane', { label: group.label, count: group.rows.length })}
            </h2>
            <ul>
              {group.rows.map((row) => (
                <li key={row.name}>
                  <strong>{String(row[definition.titleField] ?? row.name)}</strong>
                  <p>{row.name}</p>
                </li>
              ))}
            </ul>
            {!group.rows.length && <p>{text('collection.kanban.emptyLane')}</p>}
          </section>
        ))}
      </div>
    </section>
  );
}
