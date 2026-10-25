import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react"
import { Link, Navigate, useNavigate, useSearchParams } from "react-router"
import { motion } from "motion/react"
import { toast } from "sonner"
import { Dots } from "@/components/bits"
import { Emblem, Wordmark } from "@/components/layout/Brand"
import { Stamp } from "@/components/stamp/Stamp"
import { Button } from "@/components/ui/button"
import { api, ApiError } from "@/lib/api"
import { plural } from "@/lib/format"
import { signedIn, useAuthConfig, useMe } from "@/lib/queries"
import type { AuthResult } from "@/lib/types"

const SAMPLE = [
  { word: "SICHUAN", motif: "chili", region: "east-asia", date: "2026-03-14", r: -11, x: "8%", y: "12%" },
  { word: "ETHIOPIAN", motif: "coffee", region: "africa", date: "2026-05-02", r: 9, x: "56%", y: "6%" },
  { word: "OAXACAN", motif: "taco", region: "latin-america", date: "2026-06-21", r: -5, x: "30%", y: "40%" },
  { word: "GEORGIAN", motif: "cheese", region: "central-asia", date: "2026-08-09", r: 13, x: "66%", y: "46%" },
  { word: "SRI LANKAN", motif: "rice", region: "south-asia", date: "2026-09-30", r: -14, x: "12%", y: "66%" },
]

function CoverArt() {
  return (
    <div className="relative hidden overflow-hidden bg-cover text-cover-ink lg:block">
      <div className="guilloche absolute inset-0 opacity-60" />
      <div className="relative flex h-full flex-col justify-between p-12">
        <Wordmark />
        <div className="relative h-[420px]">
          {SAMPLE.map((s, i) => (
            <motion.div
              key={s.word}
              className="absolute"
              style={{ left: s.x, top: s.y }}
              initial={{ opacity: 0, scale: 1.4 }}
              animate={{ opacity: 0.95, scale: 1 }}
              transition={{ delay: 0.25 + i * 0.12, type: "spring", stiffness: 380, damping: 20 }}
            >
              <div className="rounded-full bg-[#f3ede1]/95 p-1.5">
                <Stamp word={s.word} motif={s.motif} region={s.region} date={s.date} rotation={s.r} size={132} />
              </div>
            </motion.div>
          ))}
        </div>
        <div>
          <p className="max-w-sm font-display text-[26px] leading-tight italic" style={{ fontVariationSettings: '"SOFT" 100, "WONK" 1' }}>
            “The world's kitchens are a streetcar ride away.”
          </p>
          <div className="mrz mt-8 !text-cover-muted">P&lt;CANPALATE&lt;&lt;PASSPORT&lt;&lt;EAT&lt;THE&lt;WORLD&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;</div>
        </div>
      </div>
    </div>
  )
}

function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      <CoverArt />
      <div className="flex flex-col">
        <div className="flex items-center justify-between bg-cover px-5 py-4 text-cover-ink lg:hidden" style={{ paddingTop: "max(env(safe-area-inset-top), 16px)" }}>
          <Wordmark compact />
        </div>
        <div className="flex flex-1 items-center justify-center px-5 py-10 sm:px-10">
          <div className="w-full max-w-[420px]">{children}</div>
        </div>
      </div>
    </div>
  )
}

function useRedirectIfSignedIn() {
  const { data: me } = useMe()
  return me && !me.isGuest
}

function mergedToast(r: AuthResult) {
  if (r.merged && (r.merged.visits > 0 || r.merged.saved > 0))
    toast(`Your guest passport joined your account`, {
      description: `${plural(r.merged.visits, "visit")} and ${plural(r.merged.saved, "saved place")} moved over${r.merged.skipped ? `, ${r.merged.skipped} duplicate${r.merged.skipped > 1 ? "s" : ""} skipped` : ""}.`,
    })
}

export function WelcomePage() {
  const { data: me } = useMe()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  if (me) return <Navigate to="/" replace />

  const guest = async () => {
    setBusy(true)
    try {
      const r = await api.post<AuthResult>("/auth/guest")
      signedIn(r.me)
      navigate("/")
    } catch (e) {
      toast.error((e as ApiError).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout>
      <Emblem className="mb-8 size-14 lg:hidden" />
      <div className="label-mono mb-4 text-terracotta">Toronto & the GTA</div>
      <h1 className="display-xl">
        Eat your way <span className="display-italic text-terracotta">around the world</span>, one stamp at a time.
      </h1>
      <p className="mt-5 text-[16px] text-ink-2">
        Ninety culinary traditions, real restaurants near you, and a passport that fills with every meal. Your stamps and journal sync across your phone and laptop.
      </p>
      <div className="mt-9 space-y-3">
        <Button asChild size="lg" className="w-full">
          <Link to="/signup">Create your passport</Link>
        </Button>
        <Button asChild size="lg" variant="outline" className="w-full">
          <Link to="/signin">I already have one</Link>
        </Button>
      </div>
      <div className="mt-8 border-t border-rule pt-6">
        <button type="button" onClick={guest} disabled={busy} className="text-[14px] font-medium text-ink underline decoration-rule-strong underline-offset-4 hover:decoration-ink">
          {busy ? "Opening…" : "Look around as a guest"}
        </button>
        <p className="mt-1.5 text-[13px] text-ink-3">
          A guest passport lives in this browser only. Create an account any time and everything you've stamped comes with you.
        </p>
      </div>
    </AuthLayout>
  )
}

function TextField({ label, error, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string }) {
  const id = props.id ?? props.name
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[13.5px] font-medium">
        {label}
      </label>
      <input
        id={id}
        {...props}
        aria-invalid={!!error}
        aria-describedby={error ? `${id}-err` : undefined}
        className="h-12 w-full rounded-lg border border-rule-strong bg-ivory px-3.5 text-[15px] outline-none transition-colors placeholder:text-ink-3 focus-visible:border-terracotta aria-[invalid=true]:border-destructive"
      />
      <p id={`${id}-err`} className="mt-1 min-h-[18px] text-[12.5px] text-destructive">
        {error}
      </p>
    </div>
  )
}

function GoogleButton({ onCredential }: { onCredential: (c: string) => void }) {
  const { data: config } = useAuthConfig()
  const ref = useRef<HTMLDivElement>(null)
  const clientId = config?.googleClientId
  useEffect(() => {
    if (!clientId || !ref.current) return
    const el = ref.current
    const render = () => {
      const g = (window as unknown as { google?: { accounts: { id: { initialize: (o: object) => void; renderButton: (el: HTMLElement, o: object) => void } } } }).google
      if (!g) return
      g.accounts.id.initialize({ client_id: clientId, callback: (r: { credential: string }) => onCredential(r.credential) })
      g.accounts.id.renderButton(el, { theme: "outline", size: "large", shape: "pill", width: el.clientWidth || 380, text: "continue_with" })
    }
    if (document.getElementById("gsi")) return render()
    const s = document.createElement("script")
    s.id = "gsi"
    s.src = "https://accounts.google.com/gsi/client"
    s.async = true
    s.onload = render
    document.head.appendChild(s)
  }, [clientId, onCredential])
  if (!clientId) return null
  return (
    <>
      <div ref={ref} className="flex h-11 w-full justify-center" />
      <div className="my-6 flex items-center gap-3 text-[12px] text-ink-3">
        <span className="h-px flex-1 bg-rule" /> or with email <span className="h-px flex-1 bg-rule" />
      </div>
    </>
  )
}

export function SignInPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { data: config } = useAuthConfig()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const { data: me } = useMe()
  if (useRedirectIfSignedIn()) return <Navigate to={params.get("next") ?? "/"} replace />

  const done = (r: AuthResult) => {
    signedIn(r.me)
    mergedToast(r)
    navigate(params.get("next") ?? "/")
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      done(await api.post<AuthResult>("/auth/login", { email, password }))
    } catch (err) {
      setError((err as ApiError).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout>
      <h1 className="display-lg">Welcome back</h1>
      <p className="mt-2 mb-8 text-ink-2">
        {me?.isGuest ? "Sign in and your guest stamps will be added to your account." : "Your stamps and journal are waiting, on every device."}
      </p>
      <GoogleButton
        onCredential={async (credential) => {
          try {
            done(await api.post<AuthResult>("/auth/google", { credential }))
          } catch (err) {
            setError((err as ApiError).message)
          }
        }}
      />
      <form onSubmit={submit} noValidate>
        <TextField label="Email" name="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <TextField label="Password" name="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        {error && (
          <p className="mb-3 rounded-lg bg-terracotta-soft px-3 py-2 text-[13.5px] text-terracotta-deep" role="alert">
            {error}
          </p>
        )}
        <Button type="submit" size="lg" className="w-full" disabled={busy || !email || !password}>
          {busy ? <Dots /> : "Sign in"}
        </Button>
      </form>
      <div className="mt-6 flex flex-wrap justify-between gap-3 text-[13.5px]">
        {config?.passwordResetEnabled ? (
          <Link to="/forgot" className="link-ink text-ink-2">
            Forgot your password?
          </Link>
        ) : (
          <span />
        )}
        <span className="text-ink-2">
          New here?{" "}
          <Link to="/signup" className="font-medium text-terracotta-deep">
            Create a passport
          </Link>
        </span>
      </div>
    </AuthLayout>
  )
}

export function SignUpPage() {
  const navigate = useNavigate()
  const { data: me } = useMe()
  const [form, setForm] = useState({ displayName: "", email: "", password: "" })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  if (useRedirectIfSignedIn()) return <Navigate to="/" replace />

  const done = (r: AuthResult) => {
    signedIn(r.me)
    mergedToast(r)
    toast("Your passport is ready", { description: "Sign in on any device to see the same stamps." })
    navigate("/")
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setErrors({})
    try {
      done(await api.post<AuthResult>("/auth/register", form))
    } catch (err) {
      const ae = err as ApiError
      setErrors({
        displayName: ae.field("displayName") ?? "",
        email: ae.field("email") ?? "",
        password: ae.field("password") ?? "",
        form: ae.errors ? "" : ae.message,
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout>
      <h1 className="display-lg">Create your passport</h1>
      <p className="mt-2 mb-8 text-ink-2">
        {me?.isGuest
          ? "Everything you've stamped as a guest stays with you."
          : "An account keeps your passport in sync across your phone, laptop and any browser."}
      </p>
      <GoogleButton
        onCredential={async (credential) => {
          try {
            done(await api.post<AuthResult>("/auth/google", { credential }))
          } catch (err) {
            setErrors({ form: (err as ApiError).message })
          }
        }}
      />
      <form onSubmit={submit} noValidate>
        <TextField label="What should we call you?" name="displayName" autoComplete="given-name" value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} maxLength={60} error={errors.displayName} placeholder="Shown on reviews you choose to share" />
        <TextField label="Email" name="email" type="email" autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} error={errors.email} />
        <TextField label="Password" name="password" type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} error={errors.password} placeholder="At least 8 characters" />
        {errors.form && (
          <p className="mb-3 rounded-lg bg-terracotta-soft px-3 py-2 text-[13.5px] text-terracotta-deep" role="alert">
            {errors.form}
          </p>
        )}
        <Button type="submit" size="lg" className="w-full" disabled={busy}>
          {busy ? <Dots /> : "Create passport"}
        </Button>
      </form>
      <p className="mt-6 text-[13.5px] text-ink-2">
        Already have one?{" "}
        <Link to="/signin" className="font-medium text-terracotta-deep">
          Sign in
        </Link>
      </p>
    </AuthLayout>
  )
}

export function ForgotPage() {
  const { data: config } = useAuthConfig()
  const [email, setEmail] = useState("")
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  return (
    <AuthLayout>
      <h1 className="display-lg">Reset your password</h1>
      {config && !config.passwordResetEnabled ? (
        <p className="mt-4 text-ink-2">Password reset by email isn't switched on for this server yet. If you signed up with Google, sign in with Google instead.</p>
      ) : sent ? (
        <p className="mt-4 text-ink-2" role="status">
          If an account exists for <strong>{email}</strong>, a reset link is on its way. It works for one hour.
        </p>
      ) : (
        <form
          className="mt-8"
          onSubmit={async (e) => {
            e.preventDefault()
            setBusy(true)
            setError(null)
            try {
              await api.post("/auth/forgot-password", { email })
              setSent(true)
            } catch (err) {
              setError((err as ApiError).message)
            } finally {
              setBusy(false)
            }
          }}
        >
          <TextField label="Email" name="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} error={error ?? undefined} />
          <Button type="submit" size="lg" className="w-full" disabled={busy || !email}>
            {busy ? <Dots /> : "Send reset link"}
          </Button>
        </form>
      )}
      <p className="mt-6 text-[13.5px]">
        <Link to="/signin" className="link-ink text-ink-2">
          Back to sign in
        </Link>
      </p>
    </AuthLayout>
  )
}

export function ResetPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const [password, setPassword] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const token = params.get("token") ?? ""
  return (
    <AuthLayout>
      <h1 className="display-lg">Choose a new password</h1>
      <p className="mt-2 mb-8 text-ink-2">You'll be signed out on your other devices.</p>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          setBusy(true)
          setError(null)
          try {
            const r = await api.post<AuthResult>("/auth/reset-password", { token, password })
            signedIn(r.me)
            toast("Password updated")
            navigate("/")
          } catch (err) {
            setError((err as ApiError).message)
          } finally {
            setBusy(false)
          }
        }}
      >
        <TextField label="New password" name="password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} error={error ?? undefined} />
        <Button type="submit" size="lg" className="w-full" disabled={busy || !token}>
          {busy ? <Dots /> : "Save password"}
        </Button>
      </form>
    </AuthLayout>
  )
}
