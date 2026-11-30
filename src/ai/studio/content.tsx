import type { PromptProps } from '@ant-design/x';
import { Lightning, Package, ChartBar, Sparkle } from '@phosphor-icons/react';

import type { MessageKey } from '@/app/locale/messages';

/** Geçerli dilin çeviricisi. Bileşen `useMessage()` sonucunu verir. */
type Translate = (key: MessageKey) => string;

/** Categorised suggestions in the empty state (Prompts, nested). Text comes from the catalog. */
export function welcomePrompts(m: Translate): PromptProps[] {
  return [
    {
      key: 'report',
      label: m('aiStudio.prompts.report.label'),
      icon: <ChartBar aria-hidden />,
      children: [
        {
          key: 'report-week',
          label: m('aiStudio.prompts.report.week'),
          icon: <Sparkle className="ai-spark" aria-hidden />,
        },
        {
          key: 'report-month',
          label: m('aiStudio.prompts.report.month'),
          icon: <Sparkle className="ai-spark" aria-hidden />,
        },
      ],
    },
    {
      key: 'orders',
      label: m('aiStudio.prompts.orders.label'),
      icon: <Package aria-hidden />,
      children: [
        {
          key: 'orders-late',
          label: m('aiStudio.prompts.orders.late'),
          icon: <Sparkle className="ai-spark" aria-hidden />,
        },
        {
          key: 'orders-rule',
          label: m('aiStudio.prompts.orders.rule'),
          icon: <Lightning aria-hidden />,
        },
      ],
    },
  ];
}

/** "/" commands (Suggestion). The command writes the matching suggestion into the message box. */
export function slashCommands(m: Translate) {
  return [
    {
      label: m('aiStudio.commands.report.label'),
      value: m('aiStudio.prompts.report.week'),
      icon: <ChartBar aria-hidden />,
    },
    {
      label: m('aiStudio.commands.orders.label'),
      value: m('aiStudio.prompts.orders.late'),
      icon: <Package aria-hidden />,
    },
    {
      label: m('aiStudio.commands.automation.label'),
      value: m('aiStudio.prompts.orders.rule'),
      icon: <Lightning aria-hidden />,
    },
  ];
}
