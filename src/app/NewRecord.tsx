import { useEffect, useMemo, useRef } from 'react';
import { useBlocker, useNavigate } from 'react-router-dom';

import type { ApiClient } from '@/api';
import { routes } from '@/shell/paths';
import type { CollectionAddress } from '@/shell/view-data';
import { createDocumentRecordAdapter, RecordView } from '@/views/record';

import { useLanguage, useMessage } from './locale';
import { doctypeFromSlug } from './view-data';

interface NewRecordProps extends CollectionAddress {
  api: Pick<ApiClient, 'requestDocument'>;
}

/** One unfinished form per session and address. Only a validated save replaces its history entry. */
export default function NewRecord({ api, module, doctype }: NewRecordProps) {
  const locale = useLanguage();
  const m = useMessage();
  const navigate = useNavigate();
  const adapter = useMemo(() => createDocumentRecordAdapter({ api, locale }), [api, locale]);
  const active = useRef(false);
  const saved = useRef(false);
  const blocker = useBlocker(() => !saved.current);
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    if (window.confirm(m('collection.action.leaveDraft'))) blocker.proceed();
    else blocker.reset();
  }, [blocker, m]);
  useEffect(() => {
    function warn(event: BeforeUnloadEvent) {
      if (saved.current) return;
      event.preventDefault();
      event.returnValue = true;
    }
    active.current = true;
    window.addEventListener('beforeunload', warn);
    return () => {
      active.current = false;
      window.removeEventListener('beforeunload', warn);
    };
  }, []);
  return (
    <RecordView
      createMode
      title={m('collection.action.newRecord')}
      doctype={doctypeFromSlug(doctype)}
      locale={locale}
      adapter={adapter}
      onSaved={(record) => {
        if (!active.current || saved.current) return;
        saved.current = true;
        void navigate(routes.record(module, doctype, record.name), { replace: true });
      }}
    />
  );
}
