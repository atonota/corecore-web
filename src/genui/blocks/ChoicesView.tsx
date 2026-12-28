import { Prompts } from '@ant-design/x';
import { useMessage } from '@/app/locale';
import { LocalizedXProvider } from '@/app/locale/LocalizedXProvider';
import { Sparkle } from '@phosphor-icons/react';

import type { ChoicesBlock, GenUIActionHandler } from '../types';
import { ServerText } from './ServerText';

export function ChoicesView({
  block,
  onAction,
}: {
  block: ChoicesBlock;
  onAction: GenUIActionHandler;
}) {
  const m = useMessage();
  return (
    <LocalizedXProvider>
      <section data-genui="choices" className="genui-choices" aria-label={m('genui.choices.label')}>
        <Prompts
          wrap
          items={block.items.map((label, index) => ({
            key: String(index),
            icon: <Sparkle className="ai-spark" aria-hidden />,
            label: <ServerText>{label}</ServerText>,
          }))}
          onItemClick={({ data }) => {
            const text = block.items[Number(data.key)];
            if (text !== undefined) onAction({ kind: 'ask', text });
          }}
        />
      </section>
    </LocalizedXProvider>
  );
}
