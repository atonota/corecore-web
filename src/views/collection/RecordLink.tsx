import { useEffect, useRef, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';

import { closedRecord } from './closedRecord';

/** Link from a list row to its record. The row of the open record is kept in view beside the record. */
export function RecordLink({
  name,
  to,
  children,
}: {
  name: string;
  to: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLAnchorElement>(null);
  const { pathname } = useLocation();
  useEffect(() => {
    if (ref.current?.ariaCurrent)
      ref.current.closest('li, tr')?.scrollIntoView?.({ block: 'nearest' });
  }, [pathname]);
  useEffect(() => {
    if (closedRecord.name !== name || document.activeElement !== document.body) return;
    closedRecord.name = '';
    ref.current?.focus();
  }, [name]);
  return (
    <NavLink end ref={ref} className="collection-record-link" to={to}>
      {children}
    </NavLink>
  );
}
