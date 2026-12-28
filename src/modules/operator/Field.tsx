// Label and value pair of the operator pages (CW-P37).
import type { ReactNode } from 'react';

import { useMessage } from '@/app/locale';

/** One label and value pair. An empty value reads "Not given". */
export function Field({ label, children }: { label: string; children: ReactNode }) {
  const m = useMessage();
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children ?? m('operator.notGiven')}</dd>
    </div>
  );
}
