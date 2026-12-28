import type { ScopeBlock } from '../types';
import { useGenuiStrings } from '../useGenuiStrings';
import { ServerText } from './ServerText';

/** Scope strip: tenant, environment, mode and scope are always visible. */
export function ScopeView({ block }: { block: ScopeBlock }) {
  const text = useGenuiStrings();
  return (
    <div data-genui="scope" className="genui-scope" role="group" aria-label={text.scope.name}>
      <dl>
        <div>
          <dt>{text.scope.tenant}</dt>
          <dd>{block.tenant}</dd>
        </div>
        <div>
          <dt>{text.scope.environment}</dt>
          <dd>
            <ServerText>{block.environment}</ServerText>
          </dd>
        </div>
        <div>
          <dt>{text.scope.mode}</dt>
          <dd>{text.modeLabels[block.mode]}</dd>
        </div>
        {block.scope && (
          <div>
            <dt>{text.scope.scope}</dt>
            <dd>
              <ServerText>{block.scope}</ServerText>
            </dd>
          </div>
        )}
      </dl>
    </div>
  );
}
