/**
 * Direction isolation for dynamic text (AJA-1747) and RTL icon mirroring component (CW-P12).
 *
 * A dynamic value inside a sentence is isolated with `<bdi>`. The browser then lays out the value
 * on its own and the sentence direction cannot reorder it. No invisible direction mark (LRM, RLM,
 * LRI, PDI) is added to the text, so a copied value is byte-for-byte the stored value.
 */
import type { Icon, IconProps } from '@phosphor-icons/react';
import type { ComponentPropsWithoutRef } from 'react';

import { rtlIconProps, type ListedIconName } from '@/design/icon-direction';

type BdiProps = Omit<ComponentPropsWithoutRef<'bdi'>, 'dir'>;

/**
 * A commercial code such as `AB-120/XL`. Codes are always written left to right. The text is never
 * changed for display: no hyphen, space or invisible character is added. `translate="no"` keeps
 * browser translation away from the code.
 */
export function CommercialCode({
  children,
  className,
  ...rest
}: Omit<BdiProps, 'children'> & { children: string }) {
  const classes = className ? `commercial-code ${className}` : 'commercial-code';
  return (
    <bdi {...rest} dir="ltr" translate="no" className={classes}>
      {children}
    </bdi>
  );
}

/**
 * Any other dynamic value inside a sentence, for example a number with a sign. `dir="auto"` takes the
 * direction from the first strong letter. Numbers and codes pass `dir="ltr"`.
 */
export function Isolate({ dir = 'auto', ...rest }: BdiProps & { dir?: 'ltr' | 'rtl' | 'auto' }) {
  return <bdi {...rest} dir={dir} />;
}

export interface DirectionalIconProps extends IconProps {
  icon: Icon;
  name: ListedIconName;
}

/**
 * Renders a Phosphor icon with central RTL mirroring wiring.
 * Icons in `MIRRORED_ICONS` receive `data-rtl-icon="mirror"` and flip via `[dir="rtl"]` `scale: var(--icon-rtl-scale)`.
 * Icons in `NON_MIRRORED_ICONS` remain as drawn.
 */
export function DirectionalIcon({ icon: IconComponent, name, ...rest }: DirectionalIconProps) {
  return <IconComponent {...rtlIconProps(name)} {...rest} />;
}
