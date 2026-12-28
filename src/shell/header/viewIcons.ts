import type { Icon } from '@phosphor-icons/react';
import {
  ChartBarHorizontal,
  ChartPieSlice,
  FileText,
  Kanban,
  Rows,
  Table,
  Timer,
} from '@phosphor-icons/react';

import { withRtlMirror } from '@/components/bidi';

import type { ViewType } from '../tokens';

/** Mapping for `header.viewTypes[].icon` in the source file. */
export const viewIcons: Record<ViewType, Icon> = {
  table: Rows,
  kanban: Kanban,
  pivot: Table,
  report: ChartPieSlice,
  gantt: withRtlMirror(ChartBarHorizontal, 'ChartBarHorizontal'),
  timesheet: Timer,
  form: FileText,
};
