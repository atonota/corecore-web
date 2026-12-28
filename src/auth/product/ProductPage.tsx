// AtonotA Login product page (G-165). The page needs no session and loads as a separate chunk.
// Rules: existing capabilities go in the "What's available today?" section (`ready_title`). Unbuilt ones go in "Coming soon" (`soon_title`).
// No prices are shown (G-166). No requests to external URLs without consent (G-134, G-135).
// Measurement (CW-P43, CW-P44): vendor code loads only after the visitor's consent.
// Texts live in `messages.json`. Sizes come from the project's CSS variables.
import { Consent } from '@/modules/settings/Consent';
import type { ApiClient } from '@/api/client';

import { useState, type ReactNode } from 'react';

import { useAnalytics, usePageView } from '@/analytics/react';
import { readAnalyticsSettings } from '@/analytics/settings';
import { FALLBACK_LANGUAGE, PRODUCT_TAGS } from '@/app/locale/language';

import { ConsentPanel } from './ConsentPanel';
import { valueProps, type ValueProp } from './content';
import messages from './messages.json';
import { PRODUCT_PATH, type ProductTag } from './path';
import './product.css';
import { ProductLanguage } from './ProductLanguage';

function ValueList({ items, text }: { text: typeof messages.tr; items: readonly ValueProp[] }) {
  return (
    <ul className="product-values">
      {items.map((item) => {
        const value = text.values[item.key];
        return (
          <li key={item.key} data-requirement={item.requirement}>
            <h3 className="product-value-title">{value.title}</h3>
            <p className="product-text">{value.body}</p>
          </li>
        );
      })}
    </ul>
  );
}

function Part({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className="product-part" aria-labelledby={id}>
      <h2 id={id} className="product-heading">
        {title}
      </h2>
      {children}
    </section>
  );
}

export default function ProductPage({
  tag = PRODUCT_TAGS.tr,
  consent,
}: {
  tag?: ProductTag;
  consent?: ApiClient['consent'];
}) {
  const [settings] = useState(() => readAnalyticsSettings());
  useAnalytics('public');
  usePageView(PRODUCT_PATH, PRODUCT_PATH);
  const catalog = tag === PRODUCT_TAGS.tr ? 'tr' : FALLBACK_LANGUAGE;
  const text = messages[catalog];
  const ready = valueProps.filter((item) => item.status === 'ready');
  const soon = valueProps.filter((item) => item.status === 'soon');
  return (
    <div className="product-page">
      <ProductLanguage key={tag} tag={tag} />
      {consent && <Consent request={consent} tag={tag} visitor />}
      <main className="product-body" lang={catalog} aria-labelledby="product-title">
        <header className="product-part">
          <h1 id="product-title" className="product-heading">
            {text.title}
          </h1>
          <p className="product-text">{text.lead}</p>
          <p className="product-text">{text.lead_more}</p>
        </header>
        <ConsentPanel settings={settings} text={text.consent} />
        <Part id="product-ready" title={text.ready_title}>
          <ValueList text={text} items={ready} />
        </Part>
        <Part id="product-soon" title={text.soon_title}>
          <p className="product-text">{text.soon_intro}</p>
          <ValueList text={text} items={soon} />
        </Part>
        <Part id="product-pricing" title={text.pricing_title}>
          <p className="product-text">{text.pricing_body}</p>
          <p className="product-text">{text.pricing_more}</p>
        </Part>
        <Part id="product-license" title={text.license_title}>
          <p className="product-text">{text.license_product}</p>
          <p className="product-text">{text.license_components}</p>
        </Part>
        <p className="product-text">
          {/* Panel home page: `/panel/` in production, `/` locally. */}
          <a href={import.meta.env.BASE_URL}>{text.cta}</a>
        </p>
      </main>
    </div>
  );
}
