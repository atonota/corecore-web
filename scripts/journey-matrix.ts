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
export type Status = 'pass' | 'fail' | 'not_run' | 'not_applicable';
