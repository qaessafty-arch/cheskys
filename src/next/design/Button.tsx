import type { ButtonHTMLAttributes } from 'react';

/** A key: it has a lower edge, and goes down when pressed. */
export const KEY = 'inline-flex min-h-11 items-center justify-center rounded-md font-semibold shadow-[inset_0_-2px_0_rgb(0_0_0/0.28)] active:translate-y-px active:shadow-none';
export const LOOK = {
  primary: 'bg-accent-strong text-white hover:bg-accent-hover',
  secondary: 'bg-surface-raised text-text-primary hover:bg-border',
};
/** The one thing to do on a page. */
export const BIG = `${KEY} ${LOOK.primary} min-h-14 px-8 text-lg`;

export function Button({ look = 'primary', className = '', type = 'button', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { look?: keyof typeof LOOK }) {
  return <button type={type} className={`${KEY} px-5 text-sm disabled:opacity-45 ${LOOK[look]} ${className}`} {...rest} />;
}
