import { useMemo } from 'react';

import { useLanguage } from '@/app/locale/language-context';

import { useModule } from '../context';
import type { CoverageKind, CoverageStatus } from './coverage';

const en = {
  title: 'Panel coverage',
  intro:
    'This page compares the paths the server allows with the screens and actions the panel has. A visible link alone does not count as covered.',
  gaps: 'Paths without a counterpart',
  noGaps: 'Every allowed path has a counterpart in the panel.',
  core: 'Core',
  external: 'External packages',
  empty: 'No paths to measure.',
  refresh: 'Measure again',
  kind: {
    menu: 'Menu',
    screen: 'Screen',
    action: 'Action',
    module: 'Module',
  } satisfies Record<CoverageKind, string>,
  status: {
    covered: 'Covered',
    missing: 'No counterpart',
    unauthorized: 'Unauthorised',
    untested: 'Not tested',
  } satisfies Record<CoverageStatus, string>,
};

const tr: typeof en = {
  title: 'Panel kapsamı',
  intro:
    'Bu sayfa sunucunun izin verdiği yolları paneldeki ekran ve işlemlerle karşılaştırır. Yalnız görünen bağlantı kapsanmış sayılmaz.',
  gaps: 'Karşılığı olmayan yollar',
  noGaps: 'İzin verilen her yolun panelde karşılığı var.',
  core: 'Çekirdek',
  external: 'Dış paketler',
  empty: 'Ölçülecek yol yok.',
  refresh: 'Yeniden ölç',
  kind: {
    menu: 'Menü',
    screen: 'Ekran',
    action: 'İşlem',
    module: 'Modül',
  },
  status: {
    covered: 'Kapsanıyor',
    missing: 'Karşılığı yok',
    unauthorized: 'Yetkisiz',
    untested: 'Sınanmadı',
  },
};

const catalog = { en, tr };

export function useCoverageCopy() {
  const env = useModule();
  const appLanguage = useLanguage();
  const language = env?.locale ?? appLanguage;
  return useMemo(() => catalog[language], [language]);
}
