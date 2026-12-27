import { useLocation, useMatches } from 'react-router-dom';

import { useAnalytics, usePageView } from '@/analytics/react';

import { panelRouteTemplate } from './panelRouteTemplate';

/**
 * Panel measurement observer (CW-P44, G-135).
 * Dispatches one `page_view` per route change with the route template; re-renders send nothing.
 */
export function PanelMeasurement() {
  const { pathname } = useLocation();
  const matches = useMatches();
  const params = matches[matches.length - 1]?.params ?? {};
  useAnalytics('authenticated');
  usePageView(panelRouteTemplate(pathname, params), pathname);
  return null;
}
