import type { Icon, IconProps } from '@phosphor-icons/react';
import { createElement, forwardRef } from 'react';

import { rtlIconProps, type ListedIconName } from '@/design/icon-direction';

/** Wraps a Phosphor icon component so dynamic icon tables preserve RTL mirroring metadata. */
export function withRtlMirror(IconComponent: Icon, name: ListedIconName): Icon {
  const Wrapped = forwardRef<SVGSVGElement, IconProps>((props, ref) =>
    createElement(IconComponent, { ref, ...rtlIconProps(name), ...props }),
  );
  Wrapped.displayName = `RtlIcon(${name})`;
  return Wrapped as unknown as Icon;
}
