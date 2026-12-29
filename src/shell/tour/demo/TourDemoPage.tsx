import { Button, Input } from 'antd';
import { useId, useMemo } from 'react';

import { useLanguage } from '@/app/locale';

import type { TourDefinition } from '../model';
import { createBrowserTourStore } from '../store';
import { TourPanel, TourRestartButton } from '../TourPanel';
import { useTour } from '../useTour';
import { tourDemoMessages } from './messages';

type DemoText = (typeof tourDemoMessages)[keyof typeof tourDemoMessages];

/**
 * Demo tour covering steps with no target, a field target and an ID target.
 * Text comes from `messages.ts` next to this file. IDs stay stable across locales.
 */
function demoTour(text: DemoText): TourDefinition {
  return {
    id: 'demo-leave-application',
    version: 1,
    label: text.title,
    steps: [
      {
        id: 'intro',
        title: text.intro.title,
        body: text.intro.body,
      },
      {
        id: 'reason',
        title: text.reason.title,
        body: text.reason.body,
        target: { doctype: 'Leave Application', fieldname: 'reason' },
      },
      {
        id: 'save',
        title: text.save.title,
        body: text.save.body,
        target: { tourId: 'demo-save' },
      },
    ],
  };
}

/**
 * Demo page of the G-139 tour engine. Opens at `/_demo/tour` only in the e2e build.
 * Progress lives in browser storage. Reloading the page imitates the next visit.
 * Product pages use the server store: `@/api/tour-client`.
 */
export default function TourDemoPage() {
  const text = tourDemoMessages[useLanguage()];
  const store = useMemo(() => createBrowserTourStore(window.localStorage, 'demo-user'), []);
  const definition = useMemo(() => demoTour(text), [text]);
  const tour = useTour({ definition, store });
  const reasonId = useId();
  return (
    <div className="shell-page">
      <div className="shell-body">
        <h1>{text.title}</h1>
        <p>
          <TourRestartButton tour={tour} />
        </p>
        <form
          data-doctype="Leave Application"
          aria-label={text.form.label}
          onSubmit={(event) => event.preventDefault()}
        >
          <div data-fieldname="reason">
            <label htmlFor={reasonId}>{text.form.reason}</label>
            <Input id={reasonId} name="reason" />
          </div>
          <p>
            <Button type="primary" htmlType="submit" data-tour-id="demo-save">
              {text.form.save}
            </Button>
          </p>
        </form>
        <TourPanel tour={tour} />
      </div>
    </div>
  );
}
