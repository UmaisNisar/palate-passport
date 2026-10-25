import { lazy, useEffect, useState, type ReactNode } from "react"
import { Link, useNavigate } from "react-router"
import { Download, LogOut, Monitor, Moon, Sun } from "lucide-react"
import { toast } from "sonner"
import { Dots } from "@/components/bits"
import { InstallSection } from "@/components/InstallPrompt"
import { useLocationPicker } from "@/components/LocationPicker"
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Slider } from "@/components/ui/slider"
import { Switch } from "@/components/ui/switch"
import { api, ApiError } from "@/lib/api"
import { formatInstant } from "@/lib/format"
import { useIsDesktop } from "@/lib/hooks"
import { location, useLocationState } from "@/lib/location"
import { keys, queryClient, signedOut, useMe, useSavePreferences } from "@/lib/queries"
import type { Diet, Me, Preferences } from "@/lib/types"
import { cn } from "@/lib/utils"

const DIETS: [Diet, string, string][] = [
  ["halal", "Halal", "Prefer places that list halal"],
  ["no-pork", "No pork", "Flag pork-heavy dishes and favour pork-free picks"],
  ["vegetarian", "Vegetarian", "Prefer places with vegetarian options"],
  ["vegan", "Vegan", "Prefer places with vegan options"],
  ["gluten-free", "Gluten-free", "Prefer places listing gluten-free options"],
]

const MobileProfile = lazy(() => import("@/mobile/MobileProfile").then((m) => ({ default: m.MobileProfile })))

export function SettingsPage() {
  return useIsDesktop() ? <DesktopSettings /> : <MobileProfile />
}

function DesktopSettings() {
  const { data: me } = useMe()
  if (!me) return null
  return (
    <div className="mx-auto max-w-[760px] px-4 pt-6 pb-10 sm:px-6 lg:pt-12">
      <h1 className="display-xl">Profile</h1>
      <p className="mt-2 text-[14px] text-ink-2">{me.isGuest ? "Guest passport on this browser" : `Passport holder since ${formatInstant(me.createdAt)}`}</p>
      <div className="mt-10 space-y-12">
        {me.isGuest ? <GuestUpgrade /> : <Account me={me} />}
        <Discovery me={me} />
        <Appearance me={me} />
        <InstallSection />
        <Privacy me={me} />
        <Data me={me} />
      </div>
    </div>
  )
}

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="display-md">{title}</h2>
      {description && <p className="mt-1 text-[14px] text-ink-2">{description}</p>}
      <div className="mt-5 divide-y divide-rule rounded-xl border border-rule bg-ivory">{children}</div>
    </section>
  )
}

function Row({ label, hint, children, stack }: { label: ReactNode; hint?: ReactNode; children?: ReactNode; stack?: boolean }) {
  return (
    <div className={cn("px-5 py-4", stack ? "space-y-3" : "flex flex-wrap items-center justify-between gap-x-4 gap-y-3")}>
      <div className="min-w-0">
        <div className="text-[14.5px] font-medium">{label}</div>
        {hint && <div className="mt-0.5 text-[13px] text-ink-3">{hint}</div>}
      </div>
      {children}
    </div>
  )
}

function usePrefs(me: Me) {
  const save = useSavePreferences()
  const update = (patch: Partial<Preferences>) => {
    const next = { ...me.preferences, ...patch }
    queryClient.setQueryData<Me | null>(keys.me, (m) => (m ? { ...m, preferences: next } : m))
    save.mutate(next, { onError: (e) => toast.error((e as ApiError).message) })
  }
  return { prefs: me.preferences, update, saving: save.isPending }
}

export function GuestUpgrade() {
  return (
    <section className="rounded-xl border border-rule border-l-2 border-l-gold bg-ivory p-6">
      <h2 className="display-md">Keep your passport safe</h2>
      <p className="mt-2 text-[14.5px] text-ink-2">
        A guest passport exists only in this browser's cookie. Create an account to keep every stamp, review and photo — and open them on your phone, laptop or any browser.
      </p>
      <div className="mt-5 flex flex-wrap gap-2.5">
        <Button asChild>
          <Link to="/signup">Create an account</Link>
        </Button>
        <Button asChild variant="outline">
          <Link to="/signin">Sign in to an existing one</Link>
        </Button>
      </div>
      <p className="mt-3 text-[12.5px] text-ink-3">Signing in merges this guest passport into your account; exact duplicate visits are skipped.</p>
    </section>
  )
}

export function Account({ me }: { me: Me }) {
  const [name, setName] = useState(me.displayName)
  const [busy, setBusy] = useState(false)
  const [pw, setPw] = useState({ current: "", next: "" })
  const [pwError, setPwError] = useState<string | null>(null)
  const [pwOpen, setPwOpen] = useState(false)
  useEffect(() => setName(me.displayName), [me.displayName])

  return (
    <Section title="Account" description="Your account is what keeps this passport the same on every device.">
      <Row label="Display name" hint="Shown only on reviews you make public" stack>
        <form
          className="flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault()
            setBusy(true)
            try {
              const m = await api.patch<Me>("/me", { displayName: name })
              queryClient.setQueryData(keys.me, m)
              toast("Name updated")
            } catch (err) {
              toast.error((err as ApiError).message)
            } finally {
              setBusy(false)
            }
          }}
        >
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} className="h-10 min-w-0 flex-1 rounded-lg border border-rule-strong bg-paper px-3 text-[14.5px]" aria-label="Display name" />
          <Button type="submit" variant="outline" disabled={busy || name.trim() === me.displayName || !name.trim()}>
            Save
          </Button>
        </form>
      </Row>
      <Row label="Email" hint={me.email} />
      <Row label="Sign-in methods" hint={[me.hasPassword && "Password", me.googleLinked && "Google"].filter(Boolean).join(" · ") || "—"}>
        {me.hasPassword && (
          <Button variant="outline" size="sm" onClick={() => setPwOpen(!pwOpen)}>
            Change password
          </Button>
        )}
      </Row>
      {pwOpen && (
        <form
          className="space-y-3 px-5 py-4"
          onSubmit={async (e) => {
            e.preventDefault()
            setPwError(null)
            try {
              await api.post("/me/password", { currentPassword: pw.current, newPassword: pw.next })
              toast("Password changed", { description: "Other devices will need to sign in again." })
              setPw({ current: "", next: "" })
              setPwOpen(false)
            } catch (err) {
              setPwError((err as ApiError).message)
            }
          }}
        >
          <input type="password" autoComplete="current-password" placeholder="Current password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} className="h-10 w-full rounded-lg border border-rule-strong bg-paper px-3" aria-label="Current password" />
          <input type="password" autoComplete="new-password" placeholder="New password (8+ characters)" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} className="h-10 w-full rounded-lg border border-rule-strong bg-paper px-3" aria-label="New password" />
          {pwError && <p className="text-[13px] text-destructive">{pwError}</p>}
          <Button type="submit" size="sm">
            Update password
          </Button>
        </form>
      )}
    </Section>
  )
}

export function Discovery({ me }: { me: Me }) {
  const { prefs, update } = usePrefs(me)
  const [radius, setRadius] = useState(prefs.radiusKm)
  const loc = useLocationState()
  const picker = useLocationPicker()
  return (
    <Section title="Discovery" description="These shape what we recommend. They sync to all your devices.">
      <Row label="Discovery radius" hint="How far we look for restaurants" stack>
        <div className="flex items-center gap-4">
          <Slider value={[radius]} min={1} max={25} step={1} onValueChange={(v) => setRadius(v[0])} onValueCommit={(v) => update({ radiusKm: v[0] })} aria-label="Discovery radius" className="flex-1" />
          <span className="w-14 text-right text-[14px] font-medium tabular">{radius} km</span>
        </div>
      </Row>
      <Row label="Home area" hint={prefs.homeLabel ?? "Not set — we start from the nearest city we cover"}>
        <div className="flex shrink-0 gap-2">
          {loc.source !== "default" && loc.label !== prefs.homeLabel?.split(",")[0] && (
            <Button variant="outline" size="sm" onClick={() => update({ homeLabel: loc.detail ? `${loc.label}, ${loc.detail}` : loc.label, homeLat: loc.lat, homeLng: loc.lng })}>
              Use {loc.label}
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={picker.open}>
            Change
          </Button>
        </div>
      </Row>
      <Row label="Budget" hint="Places above it rank lower; places without a listed price still appear">
        <div className="inline-flex shrink-0 rounded-full border border-rule-strong p-0.5">
          {[null, 1, 2, 3].map((p) => (
            <button key={String(p)} type="button" aria-pressed={prefs.maxPrice === p} onClick={() => update({ maxPrice: p })} className={cn("h-8 rounded-full px-3 text-[13px]", prefs.maxPrice === p ? "bg-ink text-paper" : "text-ink-2")}>
              {p ? "$".repeat(p) : "Any"}
            </button>
          ))}
        </div>
      </Row>
      <Row label="Dietary preferences" hint="Used to rank and annotate places. Always confirm with the restaurant." stack>
        <div className="flex flex-wrap gap-2">
          {DIETS.map(([k, l, h]) => {
            const on = prefs.dietary.includes(k)
            return (
              <button
                key={k}
                type="button"
                title={h}
                aria-pressed={on}
                onClick={() => update({ dietary: on ? prefs.dietary.filter((d) => d !== k) : [...prefs.dietary, k] })}
                className={cn("h-9 rounded-full border px-3.5 text-[13.5px]", on ? "border-ink bg-ink text-paper" : "border-rule-strong text-ink-2 hover:text-ink")}
              >
                {l}
              </button>
            )
          })}
        </div>
      </Row>
    </Section>
  )
}

export function Appearance({ me }: { me: Me }) {
  const { prefs, update } = usePrefs(me)
  return (
    <Section title="Appearance">
      <Row label="Theme" hint="Day is parchment; night is a midnight journal">
        <div className="inline-flex shrink-0 rounded-full border border-rule-strong p-0.5" role="radiogroup" aria-label="Theme">
          {(
            [
              ["light", Sun, "Day"],
              ["dark", Moon, "Night"],
              ["system", Monitor, "Auto"],
            ] as const
          ).map(([v, Icon, l]) => (
            <button key={v} type="button" role="radio" aria-checked={prefs.theme === v} onClick={() => update({ theme: v })} className={cn("inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px]", prefs.theme === v ? "bg-ink text-paper" : "text-ink-2")}>
              <Icon className="size-3.5" /> {l}
            </button>
          ))}
        </div>
      </Row>
    </Section>
  )
}

export function Privacy({ me }: { me: Me }) {
  const { prefs, update } = usePrefs(me)
  return (
    <Section title="Privacy" description="Your journal is private unless you choose otherwise, review by review.">
      <Row label="Share new reviews publicly by default" hint="Off: every review starts private. You can change each one.">
        <Switch checked={prefs.defaultReviewsPublic} onCheckedChange={(v) => update({ defaultReviewsPublic: v })} aria-label="Share new reviews publicly by default" />
      </Row>
      <Row label="Use this device's location" hint="Read once when you ask — never in the background, never stored with your account">
        <Switch
          checked={prefs.useDeviceLocation}
          onCheckedChange={(v) => {
            update({ useDeviceLocation: v })
            if (!v && location.get().source === "device") location.reset()
          }}
          aria-label="Use this device's location"
        />
      </Row>
      <Row label="Forget location on this device" hint="Clears the place this browser remembers for discovery">
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            location.reset()
            toast("Location cleared on this device")
          }}
        >
          Clear
        </Button>
      </Row>
    </Section>
  )
}

export function Data({ me }: { me: Me }) {
  const navigate = useNavigate()
  const [del, setDel] = useState(false)
  const [confirm, setConfirm] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const signOut = async (everywhere = false) => {
    try {
      await api.post(everywhere ? "/me/logout-all" : "/auth/logout")
    } finally {
      signedOut()
      navigate("/welcome")
    }
  }

  return (
    <Section title="Your data">
      <Row label="Export everything" hint="Your passport, visits, reviews and saved places as JSON">
        <Button variant="outline" size="sm" asChild>
          <a href="/api/me/export" download>
            <Download /> Export
          </a>
        </Button>
      </Row>
      {!me.isGuest && (
        <Row label="Sign out" hint="On this device">
          <div className="flex shrink-0 gap-2">
            <Button variant="ghost" size="sm" onClick={() => signOut(true)}>
              Everywhere
            </Button>
            <Button variant="outline" size="sm" onClick={() => signOut()}>
              <LogOut /> Sign out
            </Button>
          </div>
        </Row>
      )}
      <Row label={<span className="text-destructive">Delete {me.isGuest ? "guest passport" : "account"}</span>} hint="Permanently removes every stamp, visit, review and photo">
        <Button variant="destructive" size="sm" onClick={() => setDel(true)}>
          Delete
        </Button>
      </Row>

      <AlertDialog open={del} onOpenChange={setDel}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete everything?</AlertDialogTitle>
            <AlertDialogDescription>This erases your passport on all devices. Public reviews disappear from restaurant pages. This cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-3">
            <input value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Type DELETE" className="h-10 w-full rounded-lg border border-rule-strong bg-paper px-3" aria-label="Type DELETE to confirm" />
            {me.hasPassword && <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Your password" className="h-10 w-full rounded-lg border border-rule-strong bg-paper px-3" aria-label="Password" />}
            {error && <p className="text-[13px] text-destructive">{error}</p>}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <Button
              variant="destructive"
              disabled={confirm !== "DELETE" || busy}
              onClick={async () => {
                setBusy(true)
                setError(null)
                try {
                  await api.del("/me", { confirm, password })
                  signedOut()
                  toast("Your account has been deleted")
                  navigate("/welcome")
                } catch (e) {
                  setError((e as ApiError).message)
                } finally {
                  setBusy(false)
                }
              }}
            >
              {busy ? <Dots /> : "Delete forever"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Section>
  )
}
