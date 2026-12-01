/**
 * Köşe basamakları (Karar 45, `metafrappe/backend` deposunda `docs/standards/radius.md`).
 *
 * Köşe değeri yalnız basamak listesinden gelir. Kapsül öğeler listenin dışındadır.
 * Kapsül öğe kısa kenarının yarısını alır. Örnek: yuvarlak düğme, avatar ve pill.
 */
import type { ThemeConfig } from 'antd';

import source from '../../design/source/control-size-config.json';

export const radiusLadder: readonly number[] = source.radius.ladder;

export function isLadderRadius(px: number): boolean {
  return radiusLadder.includes(px);
}

/**
 * Üst düzey boşluklardan böler. Parantez içindeki boşluk bölünmez.
 * Boşluk, sekme ve satır sonu ayraçtır. Örnek: `5px` ve alt satırda `9px`.
 */
function splitTopLevel(value: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const ch of value) {
    if (ch === '(') depth += 1;
    if (ch === ')') depth -= 1;
    if ((/\s/.test(ch) || ch === '/') && depth === 0) {
      if (current) parts.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  if (current) parts.push(current);
  return parts;
}

/**
 * Kapsül biçimi: `50%` ya da bir yükseklik tokenının yarısı, örneğin `calc(var(--tag-h) / 2)`.
 * Yükseklik tokenının adında `h` ya da `height` parçası bulunur. Örnek: `--btn-h-sm`.
 * Sabit sayının yarısı kapsül sayılmaz. Örneğin `calc(20px / 2)` reddedilir.
 */
function isCapsule(part: string): boolean {
  return part === '50%' || /^calc\(var\(--(?:\w+-)*(?:h|height)(?:-\w+)*\)\s*\/\s*2\)$/.test(part);
}

const STEP_NAMES = 'none|micro|control|ring|menu|surface|surface-lg|panel|shell-sm|shell';
/** Köşe tokenı: adında `radius` geçen değişken ya da basamak değişkeni (`--r-menu` gibi). */
const RADIUS_VAR = new RegExp(`^var\\(--(?:[\\w-]*radius[\\w-]*|r-(?:${STEP_NAMES}))\\)$`);

/**
 * Bir CSS `border-radius` değerindeki izinsiz parçaları döndürür.
 * Boş dizi değerin yönergeye uyduğunu gösterir.
 * Köşe tokenı kabul edilir. Tokenın değerini ayrı test denetler.
 */
export function radiusViolations(value: string): string[] {
  const clean = value.replace(/!important/gi, '').trim();
  return splitTopLevel(clean).filter((part) => {
    if (part === '0' || isCapsule(part)) return false;
    if (RADIUS_VAR.test(part)) return false;
    const px = /^(\d+(?:\.\d+)?)px$/.exec(part);
    return !(px && isLadderRadius(Number(px[1])));
  });
}

/**
 * Bir stil dosyasındaki izinsiz köşe bildirimlerini döndürür.
 * İki yazım taranır: `border-radius` ailesi ve köşe değişkeni tanımı.
 * Köşe değişkeninin adında `radius` geçer ya da ad `--r-` ile başlar. Örnek: `--foo-radius: 10px`.
 * CSS özellik adı büyük ve küçük harfe duyarsızdır. Örnek: `BORDER-RADIUS: 10px` de taranır.
 */
export function cssRadiusViolations(css: string): string[] {
  // `@supports (border-radius: 5px)` gibi koşullardaki parantez bildirim değildir. Koşul `{` ya da `;` ile biter.
  const clean = stripCssCommentsAndStrings(css).replace(/@[\w-]+[^{};]*/g, ' ');
  const declaration = /(--[\w-]+|\bborder(?:-[a-z]+)*-radius)\s*:\s*([^;{}]+)/gi;
  return [...clean.matchAll(declaration)].flatMap((m) => {
    const name = m[1] ?? '';
    const value = (m[2] ?? '').trim();
    if (name.startsWith('--') && !/radius/.test(name) && !name.startsWith('--r-')) return [];
    return radiusViolations(value).length > 0 ? [`${name}: ${value}`] : [];
  });
}

/**
 * Bir CSS kaynağındaki yorumları boşlukla değiştirir ve metinlerin içini boşaltır.
 * Tırnak içindeki `/*` yorum açmaz. Örnek: `content: "/*"`.
 * Metnin içi bildirim sayılmaz. Örnek: `content: "border-radius: 10px"`.
 * Tırnaklar yerinde kalır. Böylece bildirimin sınırları bozulmaz.
 */
function stripCssCommentsAndStrings(css: string): string {
  let out = '';
  let i = 0;
  while (i < css.length) {
    const ch = css[i] ?? '';
    if (css.startsWith('/*', i)) {
      const end = css.indexOf('*/', i + 2);
      i = end === -1 ? css.length : end + 2;
      // Yorumun yerine boşluk konur. Böylece `5px/**/9px` iki ayrı değer olur.
      out += ' ';
    } else if (ch === '"' || ch === "'") {
      let j = i + 1;
      while (j < css.length && css[j] !== ch && css[j] !== '\n') j += css[j] === '\\' ? 2 : 1;
      out += ch + ch;
      i = css[j] === '\n' ? j : j + 1;
    } else {
      out += ch;
      i += 1;
    }
  }
  return out;
}

const [none, micro, control, ring, menu, surface, surfaceLg, panel, shellSm, shell] =
  radiusLadder as [number, number, number, number, number, number, number, number, number, number];

/** Basamakların adları (radius.md 2. bölüm). Değerler kaynak listeden gelir. */
export const radiusStep = {
  none,
  micro,
  control,
  ring,
  menu,
  surface,
  surfaceLg,
  panel,
  shellSm,
  shell,
} as const;

/** Basamak CSS değişkenleri (radius.md 7.1). Stil dosyaları köşeyi bu adlarla alır. */
export const radiusCssVariables = {
  '--r-none': `${none}px`,
  '--r-micro': `${micro}px`,
  '--r-control': `${control}px`,
  '--r-ring': `${ring}px`,
  '--r-menu': `${menu}px`,
  '--r-surface': `${surface}px`,
  '--r-surface-lg': `${surfaceLg}px`,
  '--r-panel': `${panel}px`,
  '--r-shell-sm': `${shellSm}px`,
  '--r-shell': `${shell}px`,
} as const;

/**
 * Global antd köşe tokenları (radius.md 7.3).
 * `borderRadiusLG` açılır menüyü çizer: 5 + 4 px iç boşluk = 9.
 */
export const radiusGlobalTokens = {
  borderRadiusXS: micro,
  borderRadiusSM: control,
  borderRadius: control,
  borderRadiusLG: menu,
  borderRadiusOuter: control,
} as const;

/**
 * Kontrol köşesi her boyutta 5 px kalır (Kural 1).
 * antd bu bileşenlerde `size="large"` iken `borderRadiusLG` tokenını okur.
 */
const anchorAllSizes = {
  borderRadius: control,
  borderRadiusSM: control,
  borderRadiusLG: control,
} as const;

/** Bileşen düzeyinde köşe tokenları (radius.md 7.3). Kart köşesi kaynaktaki kart değeridir. */
export function radiusComponentTokens(cardRadius: number) {
  return {
    Button: anchorAllSizes,
    Input: anchorAllSizes,
    InputNumber: anchorAllSizes,
    Select: anchorAllSizes,
    DatePicker: anchorAllSizes,
    Cascader: anchorAllSizes,
    Mentions: anchorAllSizes,
    Radio: anchorAllSizes,
    Pagination: anchorAllSizes,
    ColorPicker: anchorAllSizes,
    // Space.Compact eki tek kontrol gibi davranır (Kural 10).
    Space: anchorAllSizes,
    // Kap 7 px olur: 5 px iç öğe + 2 px iç boşluk. Bu ölçü üç boyutta da aynıdır.
    // Küçük iç öğe `borderRadiusXS` okur. Bu yüzden o token burada 5 px'tir.
    // Büyük iç öğe için `segmentedLargeInnerSelectors`, küçük kap için `segmentedSmallBoxSelector` kuralına bakın.
    Segmented: { borderRadius: ring, borderRadiusXS: control, borderRadiusSM: control, borderRadiusLG: ring },
    Popover: { borderRadiusLG: surfaceLg },
    Card: { borderRadiusLG: cardRadius },
    Modal: { borderRadiusLG: panel },
    Notification: { borderRadiusLG: surfaceLg },
    Message: { borderRadiusLG: surfaceLg },
  } as const;
}

/**
 * antd açılır kutularının seçicileri.
 * antd bu kutuda da bileşenin `borderRadiusLG` tokenını okur. Kontrol 5 px'e sabitlenince kutu da 5 px olur.
 * Bu yüzden kutunun köşesi ayrı verilir: 9 px (radius.md 5.3, 5 + 4 px iç boşluk).
 * Projenin kendi bitişik açılır kutusu (`.atonota-control-popup`) dışarıda kalır.
 * O kutunun iç boşluğu yoktur ve kaynak karara göre 5 px köşe alır.
 */
export const popupRadiusSelectors = {
  Select: '.ant-select-dropdown:not(.atonota-control-popup)',
  Cascader: '.ant-cascader-dropdown:not(.atonota-control-popup)',
  Mentions: '.ant-mentions-dropdown.ant-mentions-dropdown',
  DatePicker: '.ant-picker-dropdown.ant-picker-dropdown .ant-picker-panel-container',
} as const;

/**
 * Büyük Segmented kontrolünün iç öğesi ve kayan göstergesi.
 * antd 5.29.3 varsayılan kabı `borderRadius`, büyük kabı `borderRadiusLG` ile çizer.
 * antd büyük iç öğeyi ve göstergeyi yine `borderRadius` ile çizer. Bu token kap için 7 px'tir.
 * Tek token iki değeri taşıyamaz. Bu yüzden büyük iç öğe köşesini ayrı kuraldan alır: 5 px.
 * antd kuralı üç sınıf taşır. Bu seçici dört sınıfla onu geçer. Yuvarlak biçim (`shape="round"`) kapsül kalır.
 */
export const segmentedLargeInnerSelectors = ['item', 'thumb'].map(
  (part) => `.ant-segmented.ant-segmented-lg:not(.ant-segmented-shape-round) .ant-segmented-${part}`,
);

/**
 * Küçük Segmented kontrolünün kabı.
 * antd 5.29.3 küçük kabı `borderRadiusSM` ile çizer. Orta boyutun iç öğesi de aynı tokenı okur: 5 px.
 * Tek token iki değeri taşıyamaz. Bu yüzden küçük kap köşesini ayrı kuraldan alır: 7 px.
 * antd kuralı iki sınıf taşır. Bu seçici üç sınıfla onu geçer. Yuvarlak biçim (`shape="round"`) kapsül kalır.
 */
export const segmentedSmallBoxSelector = '.ant-segmented.ant-segmented-sm:not(.ant-segmented-shape-round)';

type Components = NonNullable<ThemeConfig['components']>;

/** Bileşen tokenlarına köşe tokenlarını ekler. Öteki tokenlar korunur. */
export function withRadius(components: Components, cardRadius: number): Components {
  const out: Record<string, object> = { ...components };
  for (const [name, tokens] of Object.entries(radiusComponentTokens(cardRadius))) {
    out[name] = { ...(out[name] ?? {}), ...tokens };
  }
  return out as Components;
}
