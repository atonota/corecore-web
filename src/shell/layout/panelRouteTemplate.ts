import { isRouteTemplate } from '@/analytics';

/**
 * Turns the address into its route template. Each segment that holds a route parameter becomes `:name`.
 * Example: `/satis/fatura` with `{ module: 'satis', doctype: 'fatura' }` becomes `/:module/:doctype`.
 * A splat (`*`) part becomes `*`. If the result is still not a template, `/*` is sent.
 */
export function panelRouteTemplate(
  pathname: string,
  params: Readonly<Record<string, string | undefined>>,
): string {
  const named = Object.entries(params).filter(([key, value]) => key !== '*' && value);
  const splat = params['*'];
  let path = pathname;
  if (splat) path = `${path.slice(0, path.length - splat.length).replace(/\/$/, '')}/*`;
  const segments = path.split('/').map((segment) => {
    let decoded = segment;
    try {
      decoded = decodeURIComponent(segment);
    } catch {
      // A broken escape stays as it is.
    }
    const hit = named.find(([, value]) => value === decoded);
    return hit ? `:${hit[0]}` : segment;
  });
  const template = segments.join('/') || '/';
  return isRouteTemplate(template) ? template : '/*';
}
