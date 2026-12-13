import { createElement, type ComponentType } from 'react';

import { FeatureGate } from './feature-gate';
import type { FeatureFlag } from './registry';

/** Wraps a module page with its flag. The registry calls this when the page loads. */
export function withFeatureGate(flag: FeatureFlag, Page: ComponentType): ComponentType {
  return function GatedPage() {
    return createElement(FeatureGate, { flag, children: createElement(Page) });
  };
}
