import { useId } from 'react';

import { useMessage } from '@/app/locale';
import { useMessage } from '@/app/locale';
import { Input } from '@/components/controls';

import { PageHeader } from '../header/PageHeader';
import { routes } from '../paths';

const noop = () => undefined;

/**
 * Language choice demo page (AJA-1772). Opens at `/_demo/dil` only in the e2e build.
 * The page has a half-filled form, a draft and an open filter.
 * The values live only in the page's own state. They are lost if the page reloads or remounts.
 * The browser test changes the language and checks that the values remain.
 * The spelling line comes from the message catalogue. It shows the English variant (CW-P49).
 */
export default function LanguageDemoPage() {
  const id = useId();
  const m = useMessage();
  const m = useMessage();
  return (
    <div className="shell-page">
      <PageHeader
        title={m('shell.languageDemo.title')}
        crumbs={[
          { label: m('shell.page.home'), to: routes.home() },
          { label: m('shell.languageDemo.title') },
        ]}
        view="report"
        onViewChange={noop}
        state={{ kind: 'normal', syncedAt: '10:42' }}
      />
      <div className="shell-body">
        <p>{m('shell.languageDemo.intro')}</p>
        <p data-testid="language-demo-spelling">{m('languageDemo.spelling')}</p>
        <div className="shell-demo-field">
          <label htmlFor={`${id}-filter`}>{m('shell.languageDemo.filter')}</label>
          <Input id={`${id}-filter`} type="search" />
        </div>
        <form aria-label={m('shell.languageDemo.form')} className="shell-demo-form">
          <div className="shell-demo-field">
            <label htmlFor={`${id}-subject`}>{m('shell.languageDemo.subject')}</label>
            <Input id={`${id}-subject`} />
          </div>
          <div className="shell-demo-field">
            <label htmlFor={`${id}-draft`}>{m('shell.languageDemo.draft')}</label>
            <Input.TextArea id={`${id}-draft`} rows={3} />
          </div>
        </form>
      </div>
    </div>
  );
}
