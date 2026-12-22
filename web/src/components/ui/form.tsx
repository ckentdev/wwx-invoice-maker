import { Checkbox as CheckboxPrimitive } from 'radix-ui'
import { AlertCircle, Check, ChevronDown, Search, X, type LucideIcon } from 'lucide-react'
import {
  createContext,
  forwardRef,
  useContext,
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react'
import { cn } from '@/lib/utils'

const control =
  'w-full rounded-md border border-border bg-surface px-3 text-body-md text-text placeholder:text-text-muted transition-colors not-disabled:hover:border-text-muted focus:border-primary focus:outline-2 focus:outline-offset-2 focus:outline-primary disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-danger aria-invalid:ring-1 aria-invalid:ring-danger aria-invalid:focus:outline-danger'

const height = 'h-control max-md:h-control-mobile'

type FieldState = { id: string; messageId: string; hasMessage: boolean; invalid: boolean }

const FieldContext = createContext<FieldState | null>(null)

function useFieldProps<T extends { id?: string; 'aria-invalid'?: unknown; 'aria-describedby'?: string }>(props: T): T {
  const field = useContext(FieldContext)
  if (!field) return props
  return {
    ...props,
    id: props.id ?? field.id,
    'aria-invalid': props['aria-invalid'] ?? (field.invalid || undefined),
    'aria-describedby': props['aria-describedby'] ?? (field.hasMessage ? field.messageId : undefined),
  }
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...props }, ref) {
  return <input ref={ref} className={cn(control, height, className)} {...useFieldProps(props)} />
})

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, rows = 3, ...props }, ref) {
  return <textarea ref={ref} rows={rows} className={cn(control, 'py-2', className)} {...useFieldProps(props)} />
})

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, children, ...props }, ref) {
  return (
    <div className="relative">
      <select ref={ref} className={cn(control, height, 'appearance-none pr-9', className)} {...useFieldProps(props)}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-text-muted" aria-hidden />
    </div>
  )
})

export function Checkbox({
  checked,
  onCheckedChange,
  disabled,
  id,
  className,
  'aria-label': ariaLabel,
}: {
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  disabled?: boolean
  id?: string
  className?: string
  'aria-label'?: string
}) {
  return (
    <CheckboxPrimitive.Root
      id={id}
      checked={checked}
      disabled={disabled}
      aria-label={ariaLabel}
      onCheckedChange={(value) => onCheckedChange(value === true)}
      className={cn(
        'flex size-4 shrink-0 items-center justify-center rounded-sm border border-border bg-surface transition-colors data-[state=checked]:border-primary data-[state=checked]:bg-primary disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
    >
      <CheckboxPrimitive.Indicator>
        <Check className="size-3 text-on-primary" strokeWidth={3} />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  )
}

export function Label({ htmlFor, children, className }: { htmlFor?: string; children: ReactNode; className?: string }) {
  return (
    <label htmlFor={htmlFor} className={cn('mb-1 block text-label-md text-text dark:text-slate-200', className)}>
      {children}
    </label>
  )
}

export function FieldError({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <p id={id} role="alert" className="mt-1 flex items-center gap-1 text-body-sm text-danger">
      <AlertCircle className="size-4 shrink-0" aria-hidden />
      {children}
    </p>
  )
}

/**
 * Label + control + hint/error. Controls inside pick up the id, aria-invalid and aria-describedby.
 * Pass a render function to receive the generated id.
 */
export function Field({
  label,
  error,
  hint,
  className,
  optional,
  required,
  children,
}: {
  label?: ReactNode
  error?: string
  hint?: ReactNode
  className?: string
  optional?: boolean
  required?: boolean
  children: ReactNode | ((id: string) => ReactNode)
}) {
  const id = useId()
  const messageId = `${id}-message`
  return (
    <FieldContext.Provider value={{ id, messageId, hasMessage: Boolean(error || hint), invalid: Boolean(error) }}>
      <div className={className}>
        {label && (
          <Label htmlFor={id}>
            {label}
            {required && (
              <span className="ml-0.5 text-danger">
                <span aria-hidden="true">*</span>
                <span className="sr-only"> required</span>
              </span>
            )}
            {optional && <span className="ml-1 font-normal text-text-muted">optional</span>}
          </Label>
        )}
        {typeof children === 'function' ? children(id) : children}
        {error ? (
          <FieldError id={messageId}>{error}</FieldError>
        ) : hint ? (
          <p id={messageId} className="mt-1 text-body-sm text-text-muted">
            {hint}
          </p>
        ) : null}
      </div>
    </FieldContext.Provider>
  )
}

export function SearchInput({
  value,
  onChange,
  placeholder = 'Search…',
  className,
}: {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  className?: string
}) {
  return (
    <div className={cn('relative', className)}>
      <Search className="pointer-events-none absolute top-1/2 left-3 size-[18px] -translate-y-1/2 text-text-muted" aria-hidden />
      <Input value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} className="pr-9 pl-10" aria-label={placeholder} />
      {value && (
        <button type="button" onClick={() => onChange('')} className="absolute top-1/2 right-3 -translate-y-1/2 rounded-sm text-text-muted hover:text-text" aria-label="Clear search">
          <X className="size-4" />
        </button>
      )}
    </div>
  )
}

/** Comma/Enter separated tag entry, used for tech stack, skills and task tags. */
export function TagInput({ value, onChange, placeholder, icon: Icon }: { value: string[]; onChange: (value: string[]) => void; placeholder?: string; icon?: LucideIcon }) {
  const add = (raw: string) => {
    const tag = raw.trim()
    if (tag && !value.includes(tag)) onChange([...value, tag])
  }
  return (
    <div className="relative">
      {Icon && <Icon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-text-muted" aria-hidden />}
      <div className={cn(control, 'flex min-h-control flex-wrap items-center gap-1 py-1 focus-within:border-primary', Icon ? 'pr-2 pl-9' : 'px-2')}>
      {value.map((tag) => (
        <span key={tag} className="inline-flex items-center gap-1 rounded-sm bg-surface-hover px-2 py-1 text-xs font-medium dark:bg-slate-800">
          {tag}
          <button type="button" onClick={() => onChange(value.filter((t) => t !== tag))} className="text-text-muted hover:text-text" aria-label={`Remove ${tag}`}>
            <X className="size-3" />
          </button>
        </span>
      ))}
      <input
        className="min-w-24 flex-1 bg-transparent px-1 text-body-md outline-none placeholder:text-text-muted"
        placeholder={value.length ? '' : placeholder}
        onKeyDown={(event) => {
          const input = event.currentTarget
          if (event.key === 'Enter' || event.key === ',') {
            event.preventDefault()
            add(input.value)
            input.value = ''
          } else if (event.key === 'Backspace' && !input.value && value.length) {
            onChange(value.slice(0, -1))
          }
        }}
        onBlur={(event) => {
          add(event.currentTarget.value)
          event.currentTarget.value = ''
        }}
      />
      </div>
    </div>
  )
}
