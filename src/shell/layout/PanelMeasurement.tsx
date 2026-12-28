import { useLocation, useMatches } from 'react-router-dom';

import { useAnalytics, usePageView } from '@/analytics/react';

import { panelRouteTemplate } from './panelRouteTemplate';

/**
 * Panel measurement observer (CW-P43, CW-P44, G-135).
 * Dispatches one `page_view` per route change with the route template; re-renders send nothing.
 * The tenant's GTM container never runs here: its adapter allows only unauthenticated pages.
 */
export function PanelMeasurement() {
  const { pathname } = useLocation();
  // The deepest match holds every parameter. The layout's own `useParams` would not see them.
  const matches = useMatches();
  const params = matches[matches.length - 1]?.params ?? {};
  useAnalytics('authenticated');
  usePageView(panelRouteTemplate(pathname, params), pathname);
  return null;
}
