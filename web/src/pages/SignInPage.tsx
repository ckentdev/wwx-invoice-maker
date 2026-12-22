import { zodResolver } from '@hookform/resolvers/zod'
import { FileText, Lock, LogIn, Mail, ShieldCheck, UserPlus, UserRound, Users, type LucideIcon } from 'lucide-react'
import { forwardRef, useEffect, useState, type InputHTMLAttributes, type ReactNode } from 'react'
import { useForm, type FieldValues, type Path, type UseFormSetError } from 'react-hook-form'
import { z } from 'zod'
import { useAuth } from '@/auth/AuthProvider'
import { LogoMark } from '@/components/brand/Logo'
import { Button } from '@/components/ui/button'
import { InlineAlert, Spinner } from '@/components/ui/feedback'
import { Field, Input } from '@/components/ui/form'
import { Segmented } from '@/components/ui/menu'
import { API_BASE, ApiError, api, errorMessage } from '@/lib/api'
import { applyTheme } from '@/lib/theme'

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

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden>
      <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5c-.3 1.5-1.1 2.7-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.7z" />
      <path fill="#34A853" d="M12 24c3.2 0 5.9-1.1 7.9-2.9l-3.9-3c-1.1.7-2.4 1.2-4 1.2-3.1 0-5.7-2.1-6.6-4.9H1.4v3.1C3.4 21.3 7.4 24 12 24z" />
      <path fill="#FBBC05" d="M5.4 14.4c-.2-.7-.4-1.5-.4-2.4s.1-1.6.4-2.4V6.5H1.4C.5 8.2 0 10 0 12s.5 3.8 1.4 5.5l4-3.1z" />
      <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4C17.9 1.2 15.2 0 12 0 7.4 0 3.4 2.7 1.4 6.5l4 3.1C6.3 6.8 8.9 4.8 12 4.8z" />
    </svg>
  )
}

const authCard = 'flex w-full flex-col rounded-2xl border border-white/70 bg-white/90 p-6 shadow-[0_20px_50px_rgb(16_24_27_/_0.10)] backdrop-blur-md sm:p-8'

const highlights: { icon: LucideIcon; text: string }[] = [
  { icon: FileText, text: 'Design on a live page and export the same PDF.' },
  { icon: Users, text: 'Keep contacts, templates and email in one account.' },
  { icon: ShieldCheck, text: 'Your invoices stay private to you.' },
]

const IconInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { icon: LucideIcon }>(function IconInput(
  { icon: Icon, className, ...props },
  ref,
) {
  return (
    <div className="relative">
      <Icon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#5c6b70]" aria-hidden />
      <Input ref={ref} className={`pl-9 ${className ?? ''}`} {...props} />
    </div>
  )
})

function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="relative isolate min-h-dvh overflow-hidden bg-[#eef1f6] text-[#10181b]">
      <div className="pointer-events-none absolute inset-0" aria-hidden>
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(109,63,209,0.16),transparent_55%),radial-gradient(ellipse_at_bottom_right,rgba(79,70,229,0.10),transparent_50%)]" />
        <div className="absolute -top-24 -left-16 size-[28rem] rounded-full bg-[#6d3fd1]/20 blur-3xl" />
        <div className="absolute top-1/3 -right-20 size-[24rem] rounded-full bg-[#8b7cf7]/20 blur-3xl" />
        <div className="absolute -bottom-24 left-1/3 size-[22rem] rounded-full bg-[#c4b5fd]/30 blur-3xl" />
        <div
          className="absolute inset-0 opacity-50"
          style={{ backgroundImage: 'radial-gradient(rgba(16,24,27,0.10) 1px, transparent 1px)', backgroundSize: '22px 22px' }}
        />
      </div>

      <div className="relative mx-auto flex min-h-dvh w-full max-w-5xl items-center px-4 py-8 sm:px-6 lg:px-8">
        <div className="grid w-full items-stretch gap-5 lg:grid-cols-2">
          <aside className={`${authCard} hidden justify-between lg:flex`}>
            <div className="flex items-center gap-3">
              <LogoMark className="size-10" />
              <div>
                <p className="text-headline-md">Invoice Maker</p>
                <p className="text-body-sm text-[#5c6b70]">Design, duplicate and export invoices</p>
              </div>
            </div>
            <div className="space-y-4">
              <h2 className="text-[2rem] leading-tight font-bold tracking-tight">Invoices that look finished before you send them.</h2>
              <p className="text-body-md text-[#5c6b70]">Create an account, pick a template, and export a PDF that matches the page you edited.</p>
              <ul className="space-y-2 text-body-sm text-[#5c6b70]">
                {highlights.map(({ icon: Icon, text }) => (
                  <li key={text} className="flex items-center gap-2.5 rounded-lg border border-[#e6eaee] bg-[#f7f8fa] px-3 py-2">
                    <span className="grid size-7 shrink-0 place-items-center rounded-md bg-[#efe9fc] text-[#6d3fd1]">
                      <Icon className="size-3.5" aria-hidden />
                    </span>
                    {text}
                  </li>
                ))}
              </ul>
            </div>
            <p className="flex items-center gap-2 text-body-sm text-[#5c6b70]">
              <ShieldCheck className="size-4 text-[#6d3fd1]" aria-hidden />
              Sign in with email or Google to continue.
            </p>
          </aside>
          <main className="flex">{children}</main>
        </div>
      </div>
    </div>
  )
}

export function SignInPage() {
  const { loginWithGoogleCode } = useAuth()
  const [mode, setMode] = useState<'sign-in' | 'register'>('sign-in')
  const [googleEnabled, setGoogleEnabled] = useState(false)
  const [oauthError, setOauthError] = useState<string | null>(null)
  const [oauthPending, setOauthPending] = useState(() => new URLSearchParams(window.location.search).has('oauth_code'))

  useEffect(() => {
    const forceLight = () => {
      document.documentElement.classList.remove('dark')
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#ffffff')
    }
    forceLight()
    window.addEventListener('invoice-maker:theme', forceLight)
    return () => {
      window.removeEventListener('invoice-maker:theme', forceLight)
      applyTheme()
    }
  }, [])

  useEffect(() => {
    api
      .get<{ google: boolean }>('/auth/google')
      .then((status) => setGoogleEnabled(status.google))
      .catch(() => setGoogleEnabled(false))
  }, [])

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const code = params.get('oauth_code')
    const error = params.get('oauth_error')
    if (error) {
      setOauthError(error)
      window.history.replaceState({}, '', window.location.pathname)
    }
    if (!code) return

    let cancelled = false
    setOauthPending(true)
    loginWithGoogleCode(code)
      .catch((failure: unknown) => {
        if (!cancelled) setOauthError(errorMessage(failure))
      })
      .finally(() => {
        if (!cancelled) {
          setOauthPending(false)
          window.history.replaceState({}, '', window.location.pathname)
        }
      })

    return () => {
      cancelled = true
    }
  }, [loginWithGoogleCode])

  if (oauthPending) {
    return (
      <AuthShell>
        <div className={`${authCard} items-center justify-center`}>
          <div className="flex items-center gap-3 text-body-md text-[#5c6b70]">
            <Spinner />
            Finishing Google sign-in…
          </div>
        </div>
      </AuthShell>
    )
  }

  return (
    <AuthShell>
      <div className={authCard}>
        <div className="mb-6 flex items-center gap-3 lg:hidden">
          <LogoMark className="size-9" />
          <div>
            <p className="text-headline-md">Invoice Maker</p>
            <p className="text-body-sm text-[#5c6b70]">Design, duplicate and export invoices</p>
          </div>
        </div>
        <div className="space-y-1.5">
          <h1 className="text-headline-lg">{mode === 'sign-in' ? 'Welcome back' : 'Create your account'}</h1>
          <p className="text-body-md text-[#5c6b70]">{mode === 'sign-in' ? 'Sign in to pick up your invoices where you left off.' : 'Your invoices, templates and settings stay private to your account.'}</p>
        </div>
        <div className="mt-6 [&>div]:flex [&>div]:w-full [&>div>button]:flex-1 [&>div>button]:justify-center">
          <Segmented
            value={mode}
            onChange={setMode}
            options={[
              { value: 'sign-in', label: 'Sign in', icon: <LogIn /> },
              { value: 'register', label: 'Register', icon: <UserPlus /> },
            ]}
          />
        </div>
        {oauthError && (
          <div className="mt-4">
            <InlineAlert tone="danger">{oauthError}</InlineAlert>
          </div>
        )}
        <div className="mt-6 flex flex-1 flex-col space-y-4">
          <Button
            type="button"
            variant="secondary"
            className="w-full justify-center"
            disabled={!googleEnabled}
            onClick={() => {
              window.location.assign(`${API_BASE}/api/v1/auth/google/redirect`)
            }}
          >
            <GoogleMark />
            Continue with Google
          </Button>
          {!googleEnabled && <p className="text-center text-body-sm text-[#5c6b70]">Google sign-in is unavailable until this server has Google credentials.</p>}
          <div className="flex items-center gap-3 text-body-sm text-[#5c6b70]">
            <span className="h-px flex-1 bg-[#dde3e5]" />
            <span className="inline-flex items-center gap-1.5">
              <Mail className="size-3.5" aria-hidden />
              or use email
            </span>
            <span className="h-px flex-1 bg-[#dde3e5]" />
          </div>
          {mode === 'sign-in' ? <SignInForm /> : <RegisterForm />}
        </div>
      </div>
    </AuthShell>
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
        <IconInput icon={Mail} type="email" autoComplete="email" autoFocus {...register('email')} />
      </Field>
      <Field label="Password" error={errors.password?.message} required>
        <IconInput icon={Lock} type="password" autoComplete="current-password" {...register('password')} />
      </Field>
      <Button type="submit" variant="primary" className="w-full justify-center" loading={isSubmitting}>
        <LogIn />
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
        <IconInput icon={UserRound} autoComplete="name" autoFocus {...register('name')} />
      </Field>
      <Field label="Email" error={errors.email?.message} required>
        <IconInput icon={Mail} type="email" autoComplete="email" {...register('email')} />
      </Field>
      <Field label="Password" error={errors.password?.message} hint="At least 8 characters." required>
        <IconInput icon={Lock} type="password" autoComplete="new-password" {...register('password')} />
      </Field>
      <Field label="Confirm password" error={errors.password_confirmation?.message} required>
        <IconInput icon={Lock} type="password" autoComplete="new-password" {...register('password_confirmation')} />
      </Field>
      <Button type="submit" variant="primary" className="w-full justify-center" loading={isSubmitting}>
        <UserPlus />
        Create account
      </Button>
    </form>
  )
}
