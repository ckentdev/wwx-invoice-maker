import { Slot } from 'radix-ui'
import { forwardRef, type ButtonHTMLAttributes } from 'react'
import { cn } from '@/lib/utils'
import { Spinner } from './feedback'

const variants = {
  primary: 'border border-primary bg-primary text-on-primary not-disabled:hover:border-primary-hover not-disabled:hover:bg-primary-hover',
  accent: 'border border-primary bg-primary text-on-primary not-disabled:hover:border-primary-hover not-disabled:hover:bg-primary-hover',
  secondary: 'border border-border bg-surface text-text not-disabled:hover:bg-surface-hover',
  ghost: 'text-text not-disabled:hover:bg-surface-hover',
  danger: 'border border-danger bg-surface text-danger not-disabled:hover:bg-red-50 dark:not-disabled:hover:bg-red-950/40',
  link: 'h-auto px-0 text-primary not-disabled:hover:underline',
} as const

const sizes = {
  xs: 'h-8 gap-1 px-2 max-md:h-control-mobile',
  sm: 'h-[30px] gap-1.5 px-2.5 max-md:h-control-mobile',
  md: 'h-control gap-2 px-3 max-md:h-control-mobile',
  icon: 'size-control justify-center p-0 max-md:size-control-mobile',
} as const

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof variants
  size?: keyof typeof sizes
  loading?: boolean
  asChild?: boolean
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', loading = false, asChild = false, className, children, disabled, type, ...props },
  ref,
) {
  const classes = cn(
    'inline-flex shrink-0 items-center rounded-md text-label-md whitespace-nowrap transition-colors select-none disabled:cursor-not-allowed disabled:opacity-45 [&_svg]:size-4 [&_svg]:shrink-0',
    sizes[size],
    variants[variant],
    className,
  )

  if (asChild) {
    return (
      <Slot.Root ref={ref} className={classes} {...props}>
        {children}
      </Slot.Root>
    )
  }

  return (
    <button ref={ref} type={type ?? 'button'} className={classes} disabled={disabled || loading} {...props}>
      {loading && <Spinner className="size-4" />}
      {children}
    </button>
  )
})
