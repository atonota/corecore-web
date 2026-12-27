/**
 * AI surfaces demo page. Opens at `/_demo/genui` only in the e2e build.
 * The route line is in `src/shell/routes.ts`. The data are samples. No AI runs.
 */
import { GenUI } from '../GenUI';
import { useGenuiStrings } from '../useGenuiStrings';
import { parseBlocks } from '../schema';
import type { GenUIActionResult } from '../types';
import { NUMBER_SAMPLES, SURFACE_SAMPLES, SURFACE_STATES } from './samples';

/** An unregistered block. The screen must not draw it. */
const UNREGISTERED = { type: 'kayitsiz_blok', body: 'kayitsiz_blok body' };

const blocks = parseBlocks([...SURFACE_SAMPLES, UNREGISTERED]);
const states = parseBlocks(SURFACE_STATES);
const numbers = parseBlocks(NUMBER_SAMPLES);

const ignore = (): GenUIActionResult => 'accepted';

export default function GenuiDemoPage() {
  const text = useGenuiStrings();
  return (
    <div className="shell-page">
      <h1>{text.demo.title}</h1>
      <p>{text.demo.note}</p>
      <h2>{text.demo.sample}</h2>
      <div data-demo="genui">
        <GenUI blocks={blocks} onAction={ignore} />
      </div>
      <h2>{text.demo.states}</h2>
      <div data-demo="genui-states">
        <GenUI blocks={states} onAction={ignore} />
      </div>
      <h2>{text.demo.numbers}</h2>
      <div data-demo="numbers">
        <GenUI blocks={numbers} onAction={ignore} />
      </div>
    </div>
  );
}
