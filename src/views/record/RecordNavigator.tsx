import { CaretLeft, CaretRight } from '@phosphor-icons/react';
import { Button } from 'antd';
import { useState } from 'react';

import { rtlIconProps } from '@/design/icon-direction';

import { formatRecordInteger, formatRecordMessage } from './messages';
import type { RecordLocale, RecordNavigatorProps } from './types';

export interface InternalRecordNavigatorProps extends RecordNavigatorProps {
  onDiscardBeforeNavigate?: (() => void) | undefined;
}

/** State of the form for the app's question before a move (VIEW-13). `failed`: the last save has an open error. */
export interface LeaveState {
  dirty: boolean;
  saving: boolean;
  failed: boolean;
}

/** Question before a move that drops the unsaved draft. The navigator and the record route share it. */
export function UnsavedGuard({
  locale,
  onStay,
  onLeave,
}: {
  locale: RecordLocale;
  onStay: () => void;
  onLeave: () => void;
}) {
  return (
    <div className="rv-unsaved-guard" role="alert" data-leave-question>
      <span>{formatRecordMessage(locale, 'unsavedNavigationPrompt')}</span>
      <div className="rv-banner-actions">
        <Button onClick={onStay}>{formatRecordMessage(locale, 'unsavedNavigationStay')}</Button>
        <Button danger onClick={onLeave}>
          {formatRecordMessage(locale, 'unsavedNavigationConfirm')}
        </Button>
      </div>
    </div>
  );
}

export function RecordNavigator(props: InternalRecordNavigatorProps) {
  const {
    currentIndex,
    totalCount,
    locale = 'tr',
    disabled = false,
    hasUnsavedChanges = false,
    onNavigate,
    onDiscardBeforeNavigate,
  } = props;

  const [pendingTarget, setPendingTarget] = useState<number | null>(null);

  const safeTotal = Math.max(0, totalCount);
  const safeCurrent = safeTotal === 0 ? 0 : Math.min(Math.max(1, currentIndex), safeTotal);
  const canPrev = !disabled && safeCurrent > 1;
  const canNext = !disabled && safeCurrent < safeTotal;

  const positionLabel = formatRecordMessage(locale, 'navigatorPosition', {
    current: formatRecordInteger(locale, safeCurrent),
    total: formatRecordInteger(locale, safeTotal),
  });

  const triggerNavigation = (targetIndex: number) => {
    if (hasUnsavedChanges) {
      setPendingTarget(targetIndex);
      return;
    }
    onNavigate?.(targetIndex);
  };

  return (
    <div>
      <nav
        className="rv-navigator"
        aria-label={formatRecordMessage(locale, 'recordNavigatorLabel')}
      >
        <Button
          type="default"
          icon={<CaretLeft weight="regular" {...rtlIconProps('CaretLeft')} />}
          aria-label={formatRecordMessage(locale, 'previousRecord')}
          disabled={!canPrev}
          onClick={() => triggerNavigation(safeCurrent - 1)}
        />
        <span className="rv-navigator-pos">{positionLabel}</span>
        <Button
          type="default"
          icon={<CaretRight weight="regular" {...rtlIconProps('CaretRight')} />}
          aria-label={formatRecordMessage(locale, 'nextRecord')}
          disabled={!canNext}
          onClick={() => triggerNavigation(safeCurrent + 1)}
        />
      </nav>

      {pendingTarget !== null ? (
        <UnsavedGuard
          locale={locale}
          onStay={() => setPendingTarget(null)}
          onLeave={() => {
            setPendingTarget(null);
            onDiscardBeforeNavigate?.();
            onNavigate?.(pendingTarget);
          }}
        />
      ) : null}
    </div>
  );
}
