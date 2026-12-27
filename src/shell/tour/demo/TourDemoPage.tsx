import { Button, Input } from 'antd';
import { useId, useMemo } from 'react';

import { useMessage } from '@/app/locale';

import type { TourDefinition } from '../model';
import { createBrowserTourStore } from '../store';
import { TourPanel, TourRestartButton } from '../TourPanel';
import { useTour } from '../useTour';

type Translate = ReturnType<typeof useMessage>;

/**
 * Demo tour covering steps with no target, a field target and an ID target.
 * Text comes from the tourDemo catalogue. IDs stay stable across locales.
 */
function demoTour(m: Translate): TourDefinition {
  return {
    id: 'demo-leave-application',
    version: 1,
    label: m('tourDemo.title'),
    steps: [
      {
        id: 'intro',
        title: m('tourDemo.step.intro.title'),
        body: m('tourDemo.step.intro.body'),
      },
      {
        id: 'reason',
        title: m('tourDemo.step.reason.title'),
        body: m('tourDemo.step.reason.body'),
        target: { doctype: 'Leave Application', fieldname: 'reason' },
      },
      {
        id: 'save',
        title: m('tourDemo.step.save.title'),
        body: m('tourDemo.step.save.body'),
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
  const m = useMessage();
  const store = useMemo(() => createBrowserTourStore(window.localStorage, 'demo-user'), []);
  const definition = useMemo(() => demoTour(m), [m]);
  const tour = useTour({ definition, store });
  const reasonId = useId();
  return (
    <div className="shell-page">
      <div className="shell-body">
        <h1>{m('tourDemo.title')}</h1>
        <p>
          <TourRestartButton tour={tour} />
        </p>
        <form
          data-doctype="Leave Application"
          aria-label={m('tourDemo.form.label')}
          onSubmit={(event) => event.preventDefault()}
        >
          <div data-fieldname="reason">
            <label htmlFor={reasonId}>{m('tourDemo.form.reason')}</label>
            <Input id={reasonId} name="reason" />
          </div>
          <p>
            <Button type="primary" htmlType="submit" data-tour-id="demo-save">
              {m('tourDemo.form.save')}
            </Button>
          </p>
        </form>
        <TourPanel tour={tour} />
      </div>
    </div>
  );
}
