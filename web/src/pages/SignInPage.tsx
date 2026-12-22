import { zodResolver } from '@hookform/resolvers/zod'
import { useState, type ReactNode } from 'react'
import { useForm, type FieldValues, type Path, type UseFormSetError } from 'react-hook-form'
import { z } from 'zod'
import { useAuth } from '@/auth/AuthProvider'
import { LogoMark } from '@/components/brand/Logo'
import { Button } from '@/components/ui/button'
import { InlineAlert } from '@/components/ui/feedback'
import { Field, Input } from '@/components/ui/form'
import { Segmented } from '@/components/ui/menu'
import { ApiError, errorMessage } from '@/lib/api'

const signInSchema = z.object({
  email: z.email('Enter a valid email address.'),
  password: z.string().min(1, 'Enter your password.'),
})

const registerSchema = z
  .object({
    name: z.string().trim().min(1, 'Enter your name.').max(255),
    email: z.email('Enter a valid email address.'),
    password: z.string().min(8, 'Use at least 8 characters.'),
    password_confirmation: z.string(),
  })
  .refine((values) => values.password === values.password_confirmation, { path: ['password_confirmation'], message: 'Passwords do not match.' })

type SignInValues = z.infer<typeof signInSchema>
type RegisterValues = z.infer<typeof registerSchema>

/** Puts the API's 422 messages on the matching fields; anything else becomes the form-level error. */
function applyServerErrors<T extends FieldValues>(error: unknown, fields: Path<T>[], setError: UseFormSetError<T>): string | null {
  if (error instanceof ApiError && error.isValidation) {
    let unmatched: string | null = null
    for (const [key, messages] of Object.entries(error.errors)) {
      if (fields.includes(key as Path<T>)) setError(key as Path<T>, { message: messages[0] })
      else unmatched ??= messages[0]
    }
    return unmatched
  }
  return errorMessage(error)
}

function AuthCard({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-canvas p-4 text-text">
      <div
        className="pointer-events-none absolute inset-0 opacity-60 [mask-image:radial-gradient(ellipse_at_center,black,transparent_80%)]"
        style={{ backgroundImage: 'radial-gradient(var(--color-border) 1.2px, transparent 1.2px)', backgroundSize: '22px 22px' }}
        aria-hidden
      />
      <main className="relative w-full max-w-md overflow-hidden rounded-2xl border border-border bg-surface shadow-xl">
        <header className="flex items-center gap-3 bg-primary px-8 py-6 text-on-primary">
          <span className="grid size-11 place-items-center rounded-xl bg-on-primary/15 ring-1 ring-on-primary/25">
            <LogoMark className="size-8" />
          </span>
          <div className="leading-tight">
            <p className="text-headline-md">Invoice Maker</p>
            <p className="text-body-sm opacity-80">Design, duplicate and export invoices</p>
          </div>
        </header>
        <div className="space-y-6 px-8 py-8">{children}</div>
      </main>
    </div>
  )
}

export function SignInPage() {
  const [mode, setMode] = useState<'sign-in' | 'register'>('sign-in')

  return (
    <AuthCard>
      <div className="space-y-1.5 text-center">
        <h1 className="text-headline-lg">{mode === 'sign-in' ? 'Welcome back' : 'Create your account'}</h1>
        <p className="text-body-md text-text-muted">{mode === 'sign-in' ? 'Sign in to pick up your invoices where you left off.' : 'Your invoices, templates and settings stay private to your account.'}</p>
      </div>
      <div className="flex justify-center">
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: 'sign-in', label: 'Sign in' },
            { value: 'register', label: 'Register' },
          ]}
        />
      </div>
      {mode === 'sign-in' ? <SignInForm /> : <RegisterForm />}
    </AuthCard>
  )
}

function SignInForm() {
  const { login } = useAuth()
  const [formError, setFormError] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<SignInValues>({ resolver: zodResolver(signInSchema), defaultValues: { email: '', password: '' } })

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null)
    try {
      await login(values.email, values.password)
    } catch (error) {
      setFormError(applyServerErrors(error, ['email', 'password'], setError))
    }
  })

  return (
    <form className="space-y-4" onSubmit={onSubmit} noValidate>
      {formError && <InlineAlert tone="danger">{formError}</InlineAlert>}
      <Field label="Email" error={errors.email?.message} required>
        <Input type="email" autoComplete="email" autoFocus {...register('email')} />
      </Field>
      <Field label="Password" error={errors.password?.message} required>
        <Input type="password" autoComplete="current-password" {...register('password')} />
      </Field>
      <Button type="submit" variant="primary" className="w-full justify-center" loading={isSubmitting}>
        Sign in
      </Button>
    </form>
  )
}

function RegisterForm() {
  const { register: createAccount } = useAuth()
  const [formError, setFormError] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<RegisterValues>({ resolver: zodResolver(registerSchema), defaultValues: { name: '', email: '', password: '', password_confirmation: '' } })

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null)
    try {
      await createAccount(values.name, values.email, values.password, values.password_confirmation)
    } catch (error) {
      setFormError(applyServerErrors(error, ['name', 'email', 'password', 'password_confirmation'], setError))
    }
  })

  return (
    <form className="space-y-4" onSubmit={onSubmit} noValidate>
      {formError && <InlineAlert tone="danger">{formError}</InlineAlert>}
      <Field label="Name" error={errors.name?.message} required>
        <Input autoComplete="name" autoFocus {...register('name')} />
      </Field>
      <Field label="Email" error={errors.email?.message} required>
        <Input type="email" autoComplete="email" {...register('email')} />
      </Field>
      <Field label="Password" error={errors.password?.message} hint="At least 8 characters." required>
        <Input type="password" autoComplete="new-password" {...register('password')} />
      </Field>
      <Field label="Confirm password" error={errors.password_confirmation?.message} required>
        <Input type="password" autoComplete="new-password" {...register('password_confirmation')} />
      </Field>
      <Button type="submit" variant="primary" className="w-full justify-center" loading={isSubmitting}>
        Create account
      </Button>
    </form>
  )
}
