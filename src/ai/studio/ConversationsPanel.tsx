import { Conversations } from '@ant-design/x';
import type { Conversation } from '@ant-design/x';
import { DotsThree, Plus, Trash } from '@phosphor-icons/react';
import { Button } from 'antd';

import { useStudioStrings } from './strings';

export interface StudioConversation extends Conversation {
  key: string;
  label: string;
  group: string;
}

export function ConversationsPanel({
  items,
  activeKey,
  onSelect,
  onCreate,
  onDelete,
}: {
  items: StudioConversation[];
  activeKey: string;
  onSelect: (key: string) => void;
  onCreate: () => void;
  onDelete: (key: string) => void;
}) {
  const t = useStudioStrings();
  return (
    <nav className="ai-convs" aria-label={t.conversations}>
      <Button block icon={<Plus aria-hidden />} onClick={onCreate}>
        {t.newConversation}
      </Button>
      <Conversations
        items={items.map((item) => ({
          ...item,
          // The library's row listens to the pointer only. The click of this button reaches the row.
          label: (
            <button
              type="button"
              className="ai-conv-open"
              title={item.label}
              aria-current={item.key === activeKey || undefined}
            >
              {item.label}
            </button>
          ),
        }))}
        activeKey={activeKey}
        onActiveChange={onSelect}
        groupable
        menu={(conversation) => ({
          // The library's own trigger is an icon named "ellipsis". It is not translated and not a button.
          trigger: (
            <Button
              type="text"
              icon={<DotsThree aria-hidden />}
              aria-label={`${t.conversationActions}: ${items.find(({ key }) => key === conversation.key)?.label ?? ''}`}
            />
          ),
          items: [
            {
              key: 'delete',
              label: t.deleteConversation,
              icon: <Trash aria-hidden />,
              danger: true,
              disabled: items.length < 2,
            },
          ],
          onClick: ({ key }) => {
            if (key === 'delete') onDelete(conversation.key);
          },
        })}
      />
    </nav>
  );
}
