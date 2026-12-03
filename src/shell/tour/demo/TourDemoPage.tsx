import { Button, Input } from 'antd';
import { useId, useMemo } from 'react';

import type { TourDefinition } from '../model';
import { createBrowserTourStore } from '../store';
import { TourPanel, TourRestartButton } from '../TourPanel';
import { useTour } from '../useTour';

/** Demo tour. The steps try three kinds: no target, field target and ID target. */
const demoTour: TourDefinition = {
  id: 'demo-leave-application',
  version: 1,
  label: 'Tur denemesi',
  steps: [
    {
      id: 'intro',
      title: 'Hoş geldiniz',
      body: 'Bu kısa tur izin isteğini nasıl yazacağınızı gösterir.',
    },
    {
      id: 'reason',
      title: 'Gerekçe',
      body: 'İzin gerekçesini bu alana yazın. Tur açıkken de yazabilirsiniz.',
      target: { doctype: 'Leave Application', fieldname: 'reason' },
    },
    {
      id: 'save',
      title: 'Kaydet',
      body: 'Bitince kaydet düğmesine basın.',
      target: { tourId: 'demo-save' },
    },
  ],
};

/**
 * Demo page of the G-139 tour engine. Opens at `/_demo/tour` only in the e2e build.
 * Progress lives in browser storage. Reloading the page imitates the next visit.
 * Product pages use the server store: `@/api/tour-client`.
 */
export default function TourDemoPage() {
  const store = useMemo(() => createBrowserTourStore(window.localStorage, 'demo-user'), []);
  const tour = useTour({ definition: demoTour, store });
  const reasonId = useId();
  return (
    <div className="shell-page">
      <div className="shell-body">
        {/* ui-text-gate: allow sahip=AJA-3192 neden=Demo page opened only in the e2e build, mock text is not translated */}
        <h1>Tur denemesi</h1>
        <p>
          <TourRestartButton tour={tour} />
        </p>
        <form
          data-doctype="Leave Application"
          // ui-text-gate: allow sahip=AJA-3192 neden=Demo page opened only in the e2e build, mock text is not translated
          aria-label="İzin formu"
          onSubmit={(event) => event.preventDefault()}
        >
          <div data-fieldname="reason">
            {/* ui-text-gate: allow sahip=AJA-3192 neden=Demo page opened only in the e2e build, mock text is not translated */}
            <label htmlFor={reasonId}>Gerekçe</label>
            <Input id={reasonId} name="reason" />
          </div>
          <p>
            <Button type="primary" htmlType="submit" data-tour-id="demo-save">
              {/* ui-text-gate: allow sahip=AJA-3192 neden=Demo page opened only in the e2e build, mock text is not translated */}
              Kaydet
            </Button>
          </p>
        </form>
        <TourPanel tour={tour} />
      </div>
    </div>
  );
}
