import { TrendDown, TrendUp } from '@phosphor-icons/react';
import { useMessage } from '@/app/locale';
import { rtlIconProps } from '@/design/icon-direction';

import type { KpisBlock } from '../types';

export function KpisView({ block }: { block: KpisBlock }) {
  const m = useMessage();
  return (
    <section data-genui="kpis" className="genui-kpis" aria-label={m('genui.kpis.label')}>
      {block.items.map((item) => {
        const hasDelta = item.delta !== undefined;
        const up = (item.delta ?? 0) >= 0;
        const good = item.goodWhen === 'down' ? !up : up;
        const sign = up ? '+' : '';
        return (
          <div key={item.label} className="genui-kpi">
            <span className="genui-kpi-label">{item.label}</span>
            <strong className="genui-kpi-value">{item.value}</strong>
            {hasDelta && (
              <span className={`genui-delta ${good ? 'is-good' : 'is-bad'}`}>
                {up ? (
                  <TrendUp aria-hidden {...rtlIconProps('TrendUp')} />
                ) : (
                  <TrendDown aria-hidden {...rtlIconProps('TrendDown')} />
                )}
                {`${sign}${item.delta}${item.unit ?? ''}`}
              </span>
            )}
          </div>
        );
      })}
    </section>
  );
}
