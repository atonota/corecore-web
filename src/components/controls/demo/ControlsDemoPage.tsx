/**
 * Controls demo page. It opens at `/_demo/controls` only in the e2e build.
 * The route line is in `src/shell/routes.ts`.
 */
import { useLayoutEffect, useState } from 'react';

import {
  FALLBACK_LOCALE,
  LanguageProvider,
  foldCode,
  resolveLocale,
  useSetLanguage,
} from '@/app/locale';
import { hasPseudoLocale } from '@/app/locale/messages';

import {
  Button,
  Card,
  Checkbox,
  Dropdown,
  Input,
  InputNumber,
  Link,
  Radio,
  Ruby,
  Select,
  SplitDropdown,
  Switch,
  Tabs,
  Tag,
} from '..';
import type { DropdownItem, DropdownStyle } from '..';

import './demo.css';

const sizes = ['small', 'middle', 'large'] as const;
const styles: DropdownStyle[] = ['classic', 'shortcut', 'described', 'selectable', 'searchable'];
const items: DropdownItem[] = [
  { key: 'edit', label: 'Düzenle', group: 'Kayıt', description: 'Kaydı aç', shortcut: 'Enter' },
  { key: 'copy', label: 'Kopyala', group: 'Kayıt', description: 'Kaydı kopyala', shortcut: 'C' },
  { key: 'locked', label: 'Taşı', disabled: true, group: 'Kayıt' },
  {
    key: 'history',
    label: 'Bu kaydın daha önce yapılan tüm değişikliklerini görüntüle',
    group: 'Geçmiş',
  },
  { key: 'delete', label: 'Sil', danger: true },
];

const TR_TAG = resolveLocale('tr');
const EN_TAG = FALLBACK_LOCALE;
const RU_TAG = ['ru', 'RU'].join('-');

const DEMO_LANG_OPTIONS = [
  { value: TR_TAG, label: 'Türkçe' },
  { value: EN_TAG, label: 'English (UK)' },
  { value: RU_TAG, label: 'Русский' },
];

const DEMO_SAMPLES: Record<string, string> = {
  [TR_TAG]: 'İşlemler ve görünüm ayarlarını doğrulayın.',
  [EN_TAG]: 'Verify control typography and layout settings.',
  [RU_TAG]: 'Сохранить изменения и проверить кириллицу.',
};

function initialDemoLang(): string {
  if (typeof window === 'undefined') return TR_TAG;
  const requested = foldCode(new URLSearchParams(window.location.search).get('lang') ?? '');
  const found = DEMO_LANG_OPTIONS.find((opt) => foldCode(opt.value) === requested);
  return found ? found.value : TR_TAG;
}

function ControlsDemo({
  demoLang,
  onDemoLangChange,
}: {
  demoLang: string;
  onDemoLangChange: (next: string) => void;
}) {
  const [action, setAction] = useState('');
  const [submits, setSubmits] = useState(0);
  const setLanguage = useSetLanguage();

  return (
    <div className="controls-demo">
      <section className="controls-demo-row">
        {styles.map((style) => (
          <Dropdown
            key={style}
            label={style === 'classic' ? 'İşlemler' : style}
            style={style}
            items={items}
            selectedKey="copy"
            onSelect={setAction}
          />
        ))}
        <Checkbox data-testid="checkbox">Seç</Checkbox>
        <output data-testid="action">{action}</output>
      </section>
      <section className="controls-demo-row controls-demo-isolated">
        <SplitDropdown
          label="Dışa aktar"
          menuLabel="Dışa aktarma seçenekleri"
          items={items}
          onAction={() => setAction('export')}
          onSelect={setAction}
        />
      </section>
      {sizes.map((size) => (
        <section className="controls-demo-row" key={size} data-testid={`row-${size}`}>
          <Button size={size} data-testid={`button-${size}`}>
            Kaydet
          </Button>
          <Input aria-label="Ad" size={size} data-testid={`input-${size}`} />
          <Select
            aria-label="Durum"
            size={size}
            options={[
              { value: 'open', label: 'Açık' },
              { value: 'closed', label: 'Kapalı' },
            ]}
            defaultValue="open"
          />
          <InputNumber aria-label="Adet" size={size} data-testid={`number-${size}`} />
          <Link href="#example" size={size} data-testid={`link-${size}`}>
            Kartı gör
          </Link>
        </section>
      ))}
      <section className="controls-demo-row">
        <Radio.Group aria-label="Görünüm" defaultValue="first" data-testid="radio-buttons">
          <Radio.Button value="first" data-testid="radio">
            Birinci
          </Radio.Button>
          <Radio.Button value="second">İkinci</Radio.Button>
        </Radio.Group>
        <Switch aria-label="Etkin" data-testid="switch" />
        <Tabs options={['Gün', 'Ay']} data-testid="tabs" />
        <Tag data-testid="tag">Açık</Tag>
        <Card id="example" data-testid="card">
          Örnek kart
        </Card>
      </section>
      <section className="controls-demo-row">
        <Radio.Group aria-label="Sıklık" defaultValue="week" data-testid="radio-cards">
          <Radio value="week">Haftalık</Radio>
          <Radio value="month">Aylık</Radio>
        </Radio.Group>
        <Checkbox.Group<string>
          aria-label="Bildirimler"
          defaultValue={['mail']}
          options={[
            { value: 'mail', label: 'E-posta' },
            { value: 'sms', label: 'Kısa mesaj' },
          ]}
        />
      </section>
      <section className="controls-demo-row">
        <form
          data-testid="text-form"
          onSubmit={(event) => {
            event.preventDefault();
            setSubmits((count) => count + 1);
          }}
        >
          <Input aria-label="Kısa not" maxLength={10} showCount data-testid="limited" />
          <span data-testid="submit-count">{submits}</span>
        </form>
      </section>
      <section className="controls-demo-row">
        <span lang="ja">日本語。</span>
        <span lang="zh-Hant">
          <em>強調</em>
        </span>
        <span lang="ko">
          <em>강조</em>
        </span>
        <Ruby lang="ja" className="vertical-rl" reading="にほん">
          日本
        </Ruby>
      </section>
      <section className="controls-demo-row" data-testid="script-demo">
        <Select
          aria-label="Deneme dili"
          value={demoLang}
          options={DEMO_LANG_OPTIONS.map(({ value, label }) => ({
            value,
            label: <span lang={value}>{label}</span>,
          }))}
          onChange={(next) => {
            const code = String(next);
            setLanguage(code);
            onDemoLangChange(code);
          }}
        />
        <p className="controls-demo-text" lang={demoLang} data-testid="script-sample">
          {DEMO_SAMPLES[demoLang] ?? DEMO_SAMPLES[TR_TAG]}
        </p>
        {demoLang === TR_TAG ? (
          <span lang={TR_TAG} data-testid="turkish-glyphs">
            İığş
          </span>
        ) : null}
        <p className="controls-demo-text" dir="rtl" lang="ar" data-testid="arabic-sample">
          مرحبا بكم في لوحة التحكم
        </p>
      </section>
    </div>
  );
}

/** The demo page text defaults to Turkish and supports multi-script typography preview (CW-P7). */
export default function ControlsDemoPage() {
  const [demoLang, setDemoLang] = useState(initialDemoLang);
  useLayoutEffect(() => {
    if (hasPseudoLocale) return;
    const root = document.documentElement;
    const sync = () => {
      if (root.getAttribute('lang') !== demoLang) {
        root.setAttribute('lang', demoLang);
      }
    };
    sync();
    // Keep the chosen demo tag even after outer session boot applies the mock profile language.
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ['lang'] });
    return () => observer.disconnect();
  }, [demoLang]);
  return (
    <LanguageProvider initialLanguage={demoLang}>
      <ControlsDemo demoLang={demoLang} onDemoLangChange={setDemoLang} />
    </LanguageProvider>
  );
}
