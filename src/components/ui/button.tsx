import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/src/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-lg font-medium transition-[transform,opacity,background-color,border-color] duration-150 ease-out cursor-pointer disabled:pointer-events-none disabled:opacity-50 min-h-[44px] px-5 py-2.5 text-base',
  {
    variants: {
      variant: {
        primary:
          'stark-accent-button bg-sand text-plum border border-ivory/40 hover:bg-ivory hover:text-plum active:scale-[0.98]',
        secondary:
          'bg-plum/90 text-ivory border border-lavender/70 hover:border-sand hover:bg-lavender/20 active:scale-[0.98]',
        ghost:
          'bg-transparent text-ivory border border-transparent hover:border-lavender/50 hover:bg-lavender/15',
        toggle:
          'bg-plum/90 text-ivory border border-lavender/55 hover:border-ivory/70 min-h-[44px] px-3.5 py-2 text-sm',
        toggleActive:
          'bg-sand/20 text-white border border-sand hover:bg-sand/30 min-h-[44px] px-3.5 py-2 text-sm',
      },
      size: {
        default: 'min-h-[44px] px-5 py-2.5 text-base',
        compact: 'min-h-[44px] px-3.5 py-2 text-sm',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'default',
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, type = 'button', ...props }, ref) => {
    return (
      <button
        type={type}
        className={cn(buttonVariants({ variant, size }), className)}
        ref={ref}
        {...props}
      />
    );
  },
);
Button.displayName = 'Button';
