import { Alert, Button } from 'antd';
import { useId, type ReactNode } from 'react';

import { GenUI, GenUISkeleton } from '@/genui';
import type { GenUIActionHandler, GenUIDecisions } from '@/genui';

import type { AssistantMessage } from '../agent';
import { groupBySteps, SIMULATED_TOOLS_NOTE, type StepGroup } from './chain';
import { splitBlocks, splitLinks } from './richText';
import { useStudioStrings } from './strings';

function StepSection({ group, children }: { group: StepGroup; children: ReactNode }) {
  const id = useId();
  const t = useStudioStrings();
  return (
    <section className="ai-step" aria-labelledby={id} data-step={group.step}>
      <h2 id={id} className="ai-step-h">
        {t.steps[group.step]}
      </h2>
      {children}
    </section>
  );
}

/** Prose with links. A long address may break anywhere; the copied address is unchanged. */
function Prose({ text, caret }: { text: string; caret: boolean }) {
  return (
    <p className="ai-text">
      {splitLinks(text).map((part, index) =>
        part.kind === 'link' ? (
          <a key={index} className="ai-link" href={part.text} target="_blank" rel="noreferrer">
            {part.text}
          </a>
        ) : (
          part.text
        ),
      )}
      {caret && <span className="ai-caret" aria-hidden />}
    </p>
  );
}

/**
 * Reply text: prose and fenced code. Code scrolls sideways in its own box.
 * The box can take focus so a keyboard user can scroll it too.
 */
function ReplyText({ text, streaming }: { text: string; streaming: boolean }) {
  const t = useStudioStrings();
  const blocks = splitBlocks(text).filter((block) => block.kind === 'code' || block.text.trim());
  return (
    <>
      {blocks.map((block, index) => {
        const caret = streaming && index === blocks.length - 1;
        if (block.kind === 'text')
          return <Prose key={index} text={block.text.trim()} caret={caret} />;
        return (
          // The scroll box takes focus so the keyboard can scroll it.
          <pre key={index} className="ai-code" tabIndex={0} role="region" aria-label={t.codeBlock}>
            <code {...(block.lang ? { 'data-lang': block.lang } : {})}>{block.text}</code>
          </pre>
        );
      })}
    </>
  );
}

/**
 * Assistant reply: flow steps, streaming text and GenUI blocks.
 * Each step renders with an approved surface. Example: the scope strip and tool events at the plan step.
 * A tool event shows only when the server reports it. The model's inner thought is not shown (AX-3).
 */
export function AssistantBody({
  message,
  onAction,
  onRetry,
  retryKind,
  busy,
  decisions,
  simulated,
}: {
  message: AssistantMessage;
  onAction: GenUIActionHandler;
  onRetry: () => void;
  /** `status`: the previous message is an approval. Retry asks for the operation's status. */
  retryKind: 'status' | 'retry';
  busy: boolean;
  decisions: GenUIDecisions;
  simulated: boolean;
}) {
  const t = useStudioStrings();
  const streaming = message.phase === 'streaming';
  const done = message.phase === 'done';
  // Blocks that arrive before the stream ends are not shown (U5). Tool events show as the server sends them.
  const { groups, rest } = groupBySteps(done ? message.ui : [], message.steps);
  return (
    <div className="ai-answer">
      {groups.map((group) => (
        <StepSection key={group.step} group={group}>
          {simulated && group.blocks.some((block) => block.type === 'events') && (
            <p className="ai-note">{SIMULATED_TOOLS_NOTE}</p>
          )}
          <GenUI blocks={group.blocks} onAction={onAction} busy={busy} decisions={decisions} />
        </StepSection>
      ))}
      {message.text && <ReplyText text={message.text} streaming={streaming} />}
      {streaming && <GenUISkeleton />}
      {done && <GenUI blocks={rest} onAction={onAction} busy={busy} decisions={decisions} />}
      {message.phase === 'cancelled' && <p className="ai-note">{t.answerStopped}</p>}
      {message.phase === 'error' && (
        <Alert
          type="error"
          showIcon
          message={message.error ?? t.answerFailed}
          // The studio announcer reads the error once. The alert role would read it a second time.
          role="none"
          description={retryKind === 'status' ? t.statusRetryNote : undefined}
          action={
            <Button size="small" disabled={busy} onClick={onRetry}>
              {retryKind === 'status' ? t.askStatus : t.retry}
            </Button>
          }
        />
      )}
    </div>
  );
}
