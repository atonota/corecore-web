import { isRouteTemplate } from '@/analytics/events';

function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/**
 * Converts a live router pathname into its sanitized route template.
 * Matched parameter segments become `:paramName`, and catch-all (`*`) suffixes collapse to `*`
 * after segment decoding so percent-encoded document names never leak to vendors.
 */
export function panelRouteTemplate(
  pathname: string,
  params: Readonly<Record<string, string | undefined>>,
): string {
  const named = Object.entries(params).filter(([key, value]) => key !== '*' && value);
  const splat = params['*'];
  const rawSegments = pathname.split('/');
  const decodedSegments = rawSegments.map(decodeSegment);

  if (splat !== undefined) {
    const cleanSplat = splat.replace(/^\/+/, '');
    const decodedJoined = decodedSegments.slice(1).join('/');
    if (!cleanSplat || decodedJoined === cleanSplat) return '/*';
    const splatParts = cleanSplat.split('/');
    const keepCount = decodedSegments.length - splatParts.length;
    if (keepCount <= 1 || decodedSegments.slice(keepCount).join('/') !== cleanSplat) {
      return '/*';
    }
    const prefix = rawSegments.slice(0, keepCount).map((segment, index) => {
      const decoded = decodedSegments[index] ?? segment;
      const hit = named.find(([, value]) => value === decoded);
      return hit ? `:${hit[0]}` : segment;
    });
    const candidate = `${prefix.join('/')}/*`;
    return isRouteTemplate(candidate) ? candidate : '/*';
  }

  const segments = rawSegments.map((segment, index) => {
    const decoded = decodedSegments[index] ?? segment;
    const hit = named.find(([, value]) => value === decoded);
    return hit ? `:${hit[0]}` : segment;
  });
  const template = segments.join('/') || '/';
  return isRouteTemplate(template) ? template : '/*';
}
