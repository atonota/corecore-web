import { Minus, TrendDown, TrendUp } from '@phosphor-icons/react';
import { useFormat, useMessage, useTrendColors } from '@/app/locale';
import { rtlIconProps } from '@/design/icon-direction';

import type { KpiItem, KpisBlock } from '../types';
import { ServerText } from './ServerText';

/**
 * Colour class of a change.
 * If the boot data carries rise colours (CC-P275), the direction decides. Example: in `JP` a rise is red.
 * Otherwise the screen keeps its good and bad colours.
 */
function toneClass(item: KpiItem, hasTrendColors: boolean): string {
  const delta = item.delta ?? 0;
  if (hasTrendColors) return delta > 0 ? 'is-rise' : delta < 0 ? 'is-fall' : '';
  const up = delta >= 0;
  const good = item.goodWhen === 'down' ? !up : up;
  return good ? 'is-good' : 'is-bad';
}

export function KpisView({ block }: { block: KpisBlock }) {
  const m = useMessage();
  const format = useFormat();
  const hasTrendColors = useTrendColors() !== undefined;
  return (
    <section data-genui="kpis" className="genui-kpis" aria-label={m('genui.kpis.label')}>
      {block.items.map((item) => {
        const hasDelta = item.delta !== undefined;
        const change = item.delta ?? 0;
        // The sign is always written. Colour is not the only cue. Example: in `fr-FR` 3.2 is "+3,2".
        const delta = format.number(item.delta ?? 0, { signDisplay: 'exceptZero' });
        return (
          <div key={item.label} className="genui-kpi">
            <span className="genui-kpi-label">
              <ServerText>{item.label}</ServerText>
            </span>
            <strong className="genui-kpi-value">
              <ServerText>{item.value}</ServerText>
            </strong>
            {hasDelta && (
              <span className={`genui-delta ${toneClass(item, hasTrendColors)}`.trimEnd()}>
                {change > 0 ? (
                  <TrendUp aria-hidden {...rtlIconProps('TrendUp')} />
                ) : change < 0 ? (
                  <TrendDown aria-hidden {...rtlIconProps('TrendDown')} />
                ) : (
                  <Minus aria-hidden />
                )}
                <span>
                  {delta}
                  {item.unit && <ServerText>{item.unit}</ServerText>}
                </span>
              </span>
            )}
          </div>
        );
      })}
    </section>
  );
}
