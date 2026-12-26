import { CollectionButton as Button } from './CollectionControls';
import { useCollectionText } from './messages';

const STATE_MESSAGES = {
  loading: 'collection.state.loading',
  empty: 'collection.state.empty',
  error: 'collection.state.error',
  unauthorized: 'collection.state.unauthorized',
} as const;

export function CollectionState({
  state,
  onRetry,
}: {
  state: 'loading' | 'empty' | 'error' | 'unauthorized';
  onRetry?: () => void;
}) {
  const text = useCollectionText();
  return (
    <div
      className="collection-state"
      role={state === 'error' || state === 'unauthorized' ? 'alert' : 'status'}
    >
      <p>{text(STATE_MESSAGES[state])}</p>
      {state === 'empty' && <p>{text('collection.state.emptyHint')}</p>}
      {state === 'error' && onRetry && (
        <Button onClick={onRetry}>{text('collection.state.retry')}</Button>
      )}
    </div>
  );
}
