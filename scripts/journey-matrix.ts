export const journeys = [
  'login',
  'sidebar',
  'list',
  'form',
  'module-activation',
  'payment',
] as const;
export const inputs = ['mouse', 'touch', 'keyboard'] as const;
export const layouts = [
  'safe-area',
  'orientation',
  'zoom-200',
  'reduced-motion',
  'virtual-keyboard',
  'breakpoints',
] as const;
export const checks = [
  ...journeys.flatMap((journey) => inputs.map((input) => journey + ' / ' + input)),
  ...layouts,
];
/** Checks that open a demo page with a fake client. The others run on the real panel pages. */
export const demoChecks = ['sidebar', 'payment', 'reduced-motion', 'breakpoints'];
export type Status = 'pass' | 'fail' | 'not_run' | 'not_applicable';
