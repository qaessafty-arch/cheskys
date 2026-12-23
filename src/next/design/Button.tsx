import type { ButtonHTMLAttributes } from 'react';

const LOOK = {
  primary: 'bg-accent-strong text-white hover:bg-accent-hover',
  secondary: 'border border-border-strong bg-surface-raised text-text-primary hover:border-accent',
};

export function Button({ look = 'primary', className = '', type = 'button', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { look?: keyof typeof LOOK }) {
  return <button type={type} className={`inline-flex min-h-11 items-center justify-center rounded-md px-4 text-sm font-semibold disabled:opacity-50 ${LOOK[look]} ${className}`} {...rest} />;
}
