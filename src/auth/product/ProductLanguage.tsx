import { Button, Select } from 'antd';
import { useEffect, useState } from 'react';

import { translate } from '@/app/locale/messages';
import { foldCode } from '@/app/locale/code';
import { PRODUCT_TAGS, UI_LOCALES, FALLBACK_LANGUAGE } from '@/app/locale/language';
import { localeBundle } from '@/app/locale/locale-map';
import { productUrl, type ProductTag } from './path';

const dismissedKey = 'product.language.dismissed';
const options = Object.values(PRODUCT_TAGS).map((tag) => ({
  value: tag,
  label:
    UI_LOCALES.find((item) => item.tag === tag)?.name ??
    new Intl.DisplayNames([tag], { type: 'language' }).of(new Intl.Locale(tag).language) ??
    tag,
}));

function suggestion(tag: ProductTag) {
  if (/bot|spider|crawler|slurp|bingpreview|google-inspectiontool/i.test(navigator.userAgent))
    return;
  try {
    if (sessionStorage.getItem(dismissedKey)) return;
  } catch {
    /* Storage may be blocked. */
  }
  const base = foldCode(navigator.language).split('-')[0];
  return options.find((item) => item.value !== tag && item.value.split('-')[0] === base);
}

export function ProductLanguage({ tag }: { tag: ProductTag }) {
  const [hidden, setHidden] = useState(false);
  const suggested = hidden ? undefined : suggestion(tag);
  const catalog = tag === PRODUCT_TAGS.tr ? 'tr' : FALLBACK_LANGUAGE;
  function dismiss() {
    setHidden(true);
    try {
      sessionStorage.setItem(dismissedKey, '1');
    } catch {
      /* Keep the current page dismissed. */
    }
  }
  useEffect(() => {
    const root = document.documentElement;
    const previous = root.lang;
    root.lang = tag;
    const links = [
      { rel: 'canonical', href: productUrl(tag) },
      ...options.map(({ value }) => ({
        rel: 'alternate',
        hreflang: value,
        href: productUrl(value),
      })),
      { rel: 'alternate', hreflang: 'x-default', href: productUrl(PRODUCT_TAGS.en) },
    ].map((attrs) => {
      const link = Object.assign(document.createElement('link'), attrs);
      link.href = new URL(attrs.href, window.location.origin).href;
      document.head.append(link);
      return link;
    });
    return () => {
      root.lang = previous;
      links.forEach((link) => link.remove());
    };
  }, [tag]);
  return (
    <div className="product-language">
      {suggested && (
        <aside className="product-suggestion">
          <a lang={suggested.value} href={productUrl(suggested.value)}>
            {suggested.label}
          </a>
          <Button onClick={dismiss}>{localeBundle(catalog).antd.global?.close}</Button>
        </aside>
      )}
      <Select<ProductTag>
        aria-label={translate(catalog, 'localeDemo.language')}
        value={tag}
        options={options}
        virtual={false}
        onChange={(next) => window.location.assign(productUrl(next))}
      />
    </div>
  );
}
