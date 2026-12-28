import type { ComponentPropsWithoutRef } from 'react';

type RubyProps = ComponentPropsWithoutRef<'ruby'> & {
  children: string;
  reading: string;
};

export function Ruby({ children, reading, ...props }: RubyProps) {
  return (
    <ruby {...props}>
      <span role="group">{children}</span>
      <rt>{reading}</rt>
    </ruby>
  );
}
