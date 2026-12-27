import { ChartBar } from '@phosphor-icons/react';
import { useFormat, useMessage } from '@/app/locale';

import type { ChartBlock } from '../types';

export function ChartView({ block }: { block: ChartBlock }) {
  const m = useMessage();
  const format = useFormat();
  const max = Math.max(...block.bars.map((bar) => bar.value), 1);
  // Numbers follow the user's language. Example: in `de-DE` 1234.5 is written "1.234,5".
  const bars = block.bars.map((bar) => ({ ...bar, text: format.number(bar.value) }));
  const summary = m('genui.chart.summary', {
    title: block.title,
    bars: format.list(
      bars.map((bar) => m('genui.chart.bar', { label: bar.label, value: bar.text })),
    ),
  });
  return (
    <section data-genui="chart" className="genui-card">
      <header className="genui-card-h">
        <ChartBar aria-hidden />
        <strong>{block.title}</strong>
      </header>
      <div className="genui-bars" role="img" aria-label={summary}>
        {bars.map((bar) => (
          <div
            key={bar.label}
            className={`genui-bar${bar.value === max ? ' is-top' : ''}`}
            aria-hidden
          >
            <span className="genui-bar-v">{bar.text}</span>
            <i style={{ height: `${(bar.value / max) * 100}%` }} />
            <span className="genui-bar-l">{bar.label}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
