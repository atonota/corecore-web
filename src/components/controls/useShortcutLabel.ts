import { useEffect, useState } from 'react';
import { capitalizeCode } from '@/app/locale/code';

type Layout = Pick<ReadonlyMap<string, string>, 'get'>;
type KeyboardNavigator = Navigator & { keyboard?: { getLayoutMap?: () => Promise<Layout> } };

export function useShortcutLabel(active: boolean) {
  const [layout, setLayout] = useState<Layout>();
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    async function readLayout() {
      try {
        const map = await (navigator as KeyboardNavigator).keyboard?.getLayoutMap?.();
        if (!cancelled) setLayout(map);
      } catch {
        if (!cancelled) setLayout(undefined);
      }
    }
    void readLayout();
    return () => {
      cancelled = true;
    };
  }, [active]);

  return (key: string) => {
    const code = /^[a-z]$/i.test(key) ? `Key${capitalizeCode(key)}` : key;
    return layout?.get(code) || key;
  };
}
