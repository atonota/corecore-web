import type { ReviewBlock } from '../types';
import { ChangeTable } from './ChangeTable';
import { SourceList } from './SourceList';
import { useGenuiStrings } from '../useGenuiStrings';
import { RISK_TONE } from './SurfaceLabels';
import { ServerText } from './ServerText';

/**
 * Change review: summary, risk level, target, undo and a before/after table.
 * Read-only. The approve button lives on the confirm card (task 6b).
 */
export function ReviewView({ block }: { block: ReviewBlock }) {
  const text = useGenuiStrings();
  return (
    <div
      data-genui="review"
      className={`genui-card genui-diff-review${block.risk === 'R3' ? ' is-r3' : ''}`}
      role="group"
      aria-label={text.review}
    >
      <p className="genui-diff-summary">
        <strong>
          <ServerText>{block.summary}</ServerText>
        </strong>
      </p>
      <dl className="genui-facts">
        <dt>{text.riskLevel}</dt>
        <dd>
          <span className={`genui-badge is-${RISK_TONE[block.risk]}`}>
            {text.riskLabels[block.risk]}
          </span>
        </dd>
        <dt>{text.targetRecord}</dt>
        <dd>
          <ServerText>{block.target}</ServerText>
        </dd>
        <dt>{text.reversible}</dt>
        <dd>
          <ServerText>{block.reversible}</ServerText>
        </dd>
      </dl>
      <ChangeTable changes={block.changes} />
      <div className="genui-source">
        <div>
          <strong>{text.source}</strong>
          <SourceList items={block.sources ?? []} />
        </div>
      </div>
    </div>
  );
}
