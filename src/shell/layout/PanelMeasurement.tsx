import { useLocation, useMatches } from 'react-router-dom';

import { useAnalytics, usePageView } from '@/analytics/react';

import { panelRouteTemplate } from './panelRouteTemplate';

/**
 * Panel measurement (CW-P43). Sends one `page_view` per route change, with the route template.
 * The address never leaves the browser. A re-render with the same address sends nothing.
 * The tenant's GTM container never runs here: its adapter allows only pages without a session.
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
