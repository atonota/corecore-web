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
  noKnownGaps: 'No path without a counterpart was found.',
  untested: (count: number, text: string) =>
    count === 1
      ? `${text} path was not tested. It is not known whether it opens in the panel.`
      : `${text} paths were not tested. It is not known whether they open in the panel.`,
  core: 'Core',
  external: 'External packages',
  packageName: (number: string) => `External package ${number}`,
  empty: 'No paths to measure.',
  noneAllowed: 'No path is allowed.',
  menuCut: 'The menu could not be measured.',
  menuCutReason: 'The server did not send the menu because it is too large.',
  refresh: 'Measure again',
  refreshing: 'Measuring again. The previous result stays on the screen.',
  refreshed: 'The measurement was updated.',
  stale: 'The new measurement failed. The result on the screen is old.',
  kind: {
    menu: 'Menu',
    workspace: 'Workspace',
    screen: 'Screen',
    action: 'Action',
    module: 'Module',
  } satisfies Record<CoverageKind, string>,
  status: {
    covered: 'Covered',
    missing: 'No counterpart',
    unauthorized: 'Unauthorised',
    closed: 'Closed',
    untested: 'Not tested',
  } satisfies Record<CoverageStatus, string>,
};

const tr: typeof en = {
  title: 'Panel kapsamı',
  intro:
    'Bu sayfa sunucunun izin verdiği yolları paneldeki ekran ve işlemlerle karşılaştırır. Yalnız görünen bağlantı kapsanmış sayılmaz.',
  gaps: 'Karşılığı olmayan yollar',
  noGaps: 'İzin verilen her yolun panelde karşılığı var.',
  noKnownGaps: 'Karşılığı olmayan yol bulunmadı.',
  untested: (count, text) =>
    count === 1
      ? `${text} yol sınanmadı. Bu yolun panelde açılıp açılmadığı bilinmiyor.`
      : `${text} yol sınanmadı. Bu yolların panelde açılıp açılmadığı bilinmiyor.`,
  core: 'Çekirdek',
  external: 'Dış paketler',
  packageName: (number) => `Dış paket ${number}`,
  empty: 'Ölçülecek yol yok.',
  noneAllowed: 'İzin verilen yol yok.',
  menuCut: 'Menü ölçülemedi.',
  menuCutReason: 'Sunucu menüyü çok büyük olduğu için göndermedi.',
  refresh: 'Yeniden ölç',
  refreshing: 'Yeniden ölçülüyor. Önceki sonuç ekranda kalır.',
  refreshed: 'Ölçüm yenilendi.',
  stale: 'Yeni ölçüm yapılamadı. Ekrandaki sonuç eski.',
  kind: {
    menu: 'Menü',
    workspace: 'Çalışma alanı',
    screen: 'Ekran',
    action: 'İşlem',
    module: 'Modül',
  },
  status: {
    covered: 'Kapsanıyor',
    missing: 'Karşılığı yok',
    unauthorized: 'Yetkisiz',
    closed: 'Kapalı',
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
