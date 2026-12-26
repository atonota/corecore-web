/**
 * Bidi demo page. It opens only in the e2e build at `/_demo/bidi`.
 * The route line is in `src/shell/routes.ts`.
 *
 * The right-to-left sentence is pseudo text (pseudo locale `qps-plocm`). It is not a translation.
 * Opening the page in the right-to-left pseudo locale sets `dir="rtl"` so directional icons mirror.
 */
import {
  ArrowRight,
  CaretLeft,
  ChatCircle,
  Check,
  Clock,
  Play,
  Question,
} from '@phosphor-icons/react';

import { useMessage } from '@/app/locale';
import { Button } from '@/components/controls';

import { CommercialCode, DirectionalIcon, Isolate } from '..';

import './demo.css';

const PSEUDO_RTL = 'qps-plocm';

export default function BidiDemoPage() {
  const m = useMessage();
  return (
    <section className="bidi-demo" aria-labelledby="bidi-demo-title">
      {/* ui-text-gate: allow sahip=AJA-3216 neden=Demo page opened only in the e2e build, placeholder text is not translated */}
      <h1 id="bidi-demo-title">Yazı yönü denemesi</h1>
      {/* ui-text-gate: allow sahip=AJA-3216 neden=Demo page opened only in the e2e build, placeholder text is not translated */}
      <p>Bu sayfadaki sağdan sola cümle sahte dildir. Gerçek bir çeviri değildir.</p>
      <p dir="rtl" lang={PSEUDO_RTL} data-testid="rtl-sentence">
        {/* ui-text-gate: allow sahip=AJA-3216 neden=Demo page opened only in the e2e build, placeholder text is not translated */}
        אבג דהו <CommercialCode data-testid="commercial-code">AB-120/XL</CommercialCode> זחט (
        <Isolate dir="ltr" data-testid="negative-value">
          −5
        </Isolate>
        {/* ui-text-gate: allow sahip=AJA-3216 neden=Demo page opened only in the e2e build, placeholder text is not translated */}
        ) יכל מנס.
      </p>
      <p dir="auto" data-testid="unknown-direction">
        {/* ui-text-gate: allow sahip=AJA-3216 neden=Demo page opened only in the e2e build, placeholder text is not translated */}
        AB-120/XL
      </p>

      <div className="bidi-demo-section">
        <h2 className="bidi-demo-heading">{m('demo.bidi.icons.mirroredHeading')}</h2>
        <div className="bidi-demo-row">
          <Button
            data-testid="bidi-icon-back"
            icon={<DirectionalIcon icon={CaretLeft} name="CaretLeft" aria-hidden="true" />}
          >
            {m('demo.bidi.icons.back')}
          </Button>
          <Button
            data-testid="bidi-icon-forward"
            icon={<DirectionalIcon icon={ArrowRight} name="ArrowRight" aria-hidden="true" />}
          >
            {m('demo.bidi.icons.forward')}
          </Button>
          <Button
            data-testid="bidi-icon-chat"
            icon={<DirectionalIcon icon={ChatCircle} name="ChatCircle" aria-hidden="true" />}
          >
            {m('demo.bidi.icons.chat')}
          </Button>
        </div>
      </div>

      <div className="bidi-demo-section">
        <h2 className="bidi-demo-heading">{m('demo.bidi.icons.staticHeading')}</h2>
        <div className="bidi-demo-row">
          <Button
            data-testid="bidi-icon-clock"
            icon={<DirectionalIcon icon={Clock} name="Clock" aria-hidden="true" />}
          >
            {m('demo.bidi.icons.clock')}
          </Button>
          <Button
            data-testid="bidi-icon-play"
            icon={<DirectionalIcon icon={Play} name="Play" aria-hidden="true" />}
          >
            {m('demo.bidi.icons.play')}
          </Button>
          <Button
            data-testid="bidi-icon-check"
            icon={<DirectionalIcon icon={Check} name="Check" aria-hidden="true" />}
          >
            {m('demo.bidi.icons.check')}
          </Button>
          <Button
            data-testid="bidi-icon-question"
            icon={<DirectionalIcon icon={Question} name="Question" aria-hidden="true" />}
          >
            {m('demo.bidi.icons.question')}
          </Button>
          <span className="bidi-demo-brand">
            <span
              className="shell-logo"
              data-testid="bidi-icon-brand"
              aria-hidden="true"
              translate="no"
            >
              {/* ui-text-gate: allow sahip=CW-P12 neden=Brand logo monogram is not translatable UI text */}
              c
            </span>
            <span>{m('demo.bidi.icons.brand')}</span>
          </span>
        </div>
      </div>
    </section>
  );
}
