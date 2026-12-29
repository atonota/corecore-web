import { Link } from 'react-router-dom';

import { useLanguage } from '@/app/locale';

import { useDisplayNames } from '../display-names';
import { statusMessages } from '../status/statusMessages';
import type { ShellSearchHit } from '../view-data';

/** State of a global search. `idle` means no search was sent yet. */
export type SearchState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'done'; hits: readonly ShellSearchHit[] }
  | { kind: 'failed' };

interface SearchResultsProps {
  state: SearchState;
  /** Called when a hit opens. For example, the phone menu closes. */
  onOpen?: (() => void) | undefined;
}

/**
 * Global search hits below the command field (G-93).
 * The list shows only what the server returned. A hit without an address is plain text.
 */
export function SearchResults({ state, onOpen }: SearchResultsProps) {
  const language = useLanguage();
  const names = useDisplayNames();
  const text = language === 'tr' ? statusMessages.tr : statusMessages.en;
  if (state.kind === 'idle') return null;
  if (state.kind === 'loading') {
    return (
      <p className="shell-search-note" role="status">
        {text.searching}
      </p>
    );
  }
  if (state.kind === 'failed') {
    return (
      <p className="shell-search-note" role="alert">
        {text.searchFailed}
      </p>
    );
  }
  if (state.hits.length === 0) {
    return (
      <p className="shell-search-note" role="status">
        {text.noResults}
      </p>
    );
  }
  return (
    <ul className="shell-search" aria-label={text.results}>
      {state.hits.map((hit) => (
        <li key={`${hit.doctype}\u0000${hit.name}`}>
          {hit.href ? (
            <Link className="shell-item shell-search-hit" to={hit.href} onClick={onOpen}>
              <span className="shell-search-title">{hit.title}</span>
              <span className="shell-search-meta">{names.doctype(hit.doctype)}</span>
            </Link>
          ) : (
            <span className="shell-search-hit">
              <span className="shell-search-title">{hit.title}</span>
              <span className="shell-search-meta">{names.doctype(hit.doctype)}</span>
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
