import { ChartBar } from '@phosphor-icons/react';
import { useFormat, useMessage } from '@/app/locale';

import { useReplyLang } from '../reply-language';
import type { ChartBlock } from '../types';
import { ServerText } from './ServerText';

export function ChartView({ block }: { block: ChartBlock }) {
  const m = useMessage();
  const format = useFormat();
  const mark = useReplyLang();
  const max = Math.max(...block.bars.map((bar) => bar.value), 1);
  // Numbers follow the user's language. Example: in `de-DE` 1234.5 is written "1.234,5".
  const bars = block.bars.map((bar) => ({ ...bar, text: format.number(bar.value) }));
  // The accessible name holds only server text, so all of it is in the reply language (WCAG 3.1.2).
  // Its list word and numbers follow that language too: a German voice reads "1.234,5" and "und".
  // If the reply is in the UI language, or its language is unknown, the user's own format stays.
  const { lang } = mark;
  const spoken =
    lang && lang.split('-')[0] !== format.intl.split('-')[0]
      ? {
          number: (value: number) => new Intl.NumberFormat(lang).format(value),
          list: (items: string[]) =>
            new Intl.ListFormat(lang, { type: 'conjunction' }).format(items),
        }
      : format;
  const summary = m('genui.chart.summary', {
    title: block.title,
    bars: spoken.list(
      bars.map((bar) =>
        m('genui.chart.bar', { label: bar.label, value: spoken.number(bar.value) }),
      ),
    ),
  });
  return (
    <section data-genui="chart" className="genui-card">
      <header className="genui-card-h">
        <ChartBar aria-hidden />
        <strong>
          <ServerText>{block.title}</ServerText>
        </strong>
      </header>
      <div className="genui-bars" role="img" aria-label={summary} {...mark}>
        {bars.map((bar) => (
          <div
            key={bar.label}
            className={`genui-bar${bar.value === max ? ' is-top' : ''}`}
            aria-hidden
          >
            <span className="genui-bar-v">{bar.text}</span>
            <i style={{ height: `${(bar.value / max) * 100}%` }} />
            <span className="genui-bar-l">
              <ServerText>{bar.label}</ServerText>
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
