import { useEffect } from "react"
import { NavLink, Outlet, useLocation as useRoute } from "react-router"
import { AnimatePresence, motion } from "motion/react"
import { BookOpen, ChevronDown, CloudOff, Compass, Map, MapPin, NotebookPen, RefreshCw, UserRound } from "lucide-react"
import { toast } from "sonner"
import { Link } from "react-router"
import { useLocationPicker } from "@/components/LocationPicker"
import { useOnline } from "@/lib/hooks"
import { useLocationState } from "@/lib/location"
import { outbox, useOutbox } from "@/lib/outbox"
import { queryClient, useMe, usePassport } from "@/lib/queries"
import { plural } from "@/lib/format"
import { useSlowRequests } from "@/lib/slow"
import { cn } from "@/lib/utils"
import { RegionProgress } from "./RegionProgress"
import { Wordmark } from "./Brand"

const NAV = [
  { to: "/", label: "Discover", icon: Compass, end: true },
  { to: "/explore", label: "Explore", icon: Map },
  { to: "/passport", label: "Passport", icon: BookOpen },
  { to: "/journal", label: "Journal", icon: NotebookPen },
]

export function AppShell() {
  const route = useRoute()
  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [route.pathname])

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[268px_1fr]">
      <Sidebar />
      <div className="min-w-0">
        <MobileHeader />
        <GuestBanner />
        <SyncBar />
        {/* Explore's map column is sticky to the viewport; padding below it would push the map up at the end of the list. */}
        <main className={cn("pb-28", route.pathname === "/explore" ? "lg:pb-0" : "lg:pb-16")}>
          <Outlet />
        </main>
      </div>
      <BottomNav />
      <WakingPill />
    </div>
  )
}

function LocationChip({ onCover }: { onCover?: boolean }) {
  const loc = useLocationState()
  const picker = useLocationPicker()
  return (
    <button
      type="button"
      onClick={picker.open}
      className={cn(
        "inline-flex h-9 max-w-full min-w-0 items-center gap-1.5 rounded-full border px-3 text-[13px] transition-colors",
        onCover ? "border-cover-ink/15 text-cover-ink hover:bg-cover-ink/8" : "border-rule-strong text-ink hover:bg-paper-2",
      )}
      aria-label={`Discovering around ${loc.label}. Change location`}
    >
      <MapPin className={cn("size-3.5 shrink-0", onCover ? "text-gold" : "text-terracotta")} />
      <span className="truncate">{loc.label}</span>
      <ChevronDown className="size-3.5 shrink-0 opacity-60" />
    </button>
  )
}

function Sidebar() {
  const { data: me } = useMe()
  const { data: passport } = usePassport(!!me)
  return (
    <aside className="sticky top-0 hidden h-dvh flex-col bg-cover text-cover-ink lg:flex">
      <div className="guilloche pointer-events-none absolute inset-0 opacity-40" aria-hidden />
      <div className="relative flex h-full flex-col px-5 py-7">
        <Link to="/" className="mb-9 px-2" aria-label="Palate Passport home">
          <Wordmark />
        </Link>
        <nav aria-label="Main" className="space-y-1">
          {NAV.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.end}
              className={({ isActive }) =>
                cn(
                  "group relative flex h-11 items-center gap-3 rounded-lg px-3 text-[14.5px] transition-colors",
                  isActive ? "bg-cover-ink/10 text-cover-ink" : "text-cover-muted hover:bg-cover-ink/5 hover:text-cover-ink",
                )
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && <motion.span layoutId="nav-mark" className="absolute top-2.5 bottom-2.5 left-0 w-[2px] rounded-full bg-gold" />}
                  <n.icon className="size-[18px]" strokeWidth={1.6} />
                  {n.label}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="mt-8 rounded-xl border border-cover-ink/10 bg-cover-ink/[0.04] p-4">
          <div className="label-mono !text-cover-muted">Your passport</div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="font-display text-[30px] leading-none tabular">{passport?.stamped ?? "—"}</span>
            <span className="text-[13px] text-cover-muted">of {passport?.total ?? 90} stamps</span>
          </div>
          <RegionProgress className="mt-3" track="color-mix(in srgb, var(--cover-ink) 12%, transparent)" />
          <div className="mt-2.5 text-[12px] text-cover-muted">
            {passport ? `${plural(passport.countries, "country", "countries")} · ${passport.regions} of 10 regions` : " "}
          </div>
        </div>

        <div className="mt-6">
          <div className="label-mono mb-2 px-1 !text-cover-muted">Discovering around</div>
          <LocationChip onCover />
        </div>

        <div className="mt-auto">
          <NavLink
            to="/settings"
            className={({ isActive }) => cn("flex items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-cover-ink/5", isActive && "bg-cover-ink/10")}
          >
            <span className="grid size-9 place-items-center rounded-full border border-gold/40 font-display text-[15px] text-gold">
              {(me?.displayName ?? "?").slice(0, 1).toUpperCase()}
            </span>
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-[14px]">{me?.isGuest ? "Guest traveller" : me?.displayName}</span>
              <span className="block truncate text-[12px] text-cover-muted">{me?.isGuest ? "Not synced across devices" : "Profile & settings"}</span>
            </span>
          </NavLink>
        </div>
      </div>
    </aside>
  )
}

function MobileHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-rule/70 bg-paper/88 backdrop-blur-md lg:hidden" style={{ paddingTop: "env(safe-area-inset-top)" }}>
      <div className="flex h-14 items-center justify-between gap-3 px-4">
        <Link to="/" aria-label="Palate Passport home" className="shrink-0">
          <Wordmark compact />
        </Link>
        <div className="min-w-0">
          <LocationChip />
        </div>
      </div>
    </header>
  )
}

function BottomNav() {
  const items = [...NAV, { to: "/settings", label: "Profile", icon: UserRound, end: false }]
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 border-t border-rule bg-paper/92 backdrop-blur-md lg:hidden" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
      <div className="mx-auto grid h-16 max-w-lg grid-cols-5">
        {items.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.end}
            className={({ isActive }) => cn("relative flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors", isActive ? "text-ink" : "text-ink-3")}
          >
            {({ isActive }) => (
              <>
                {isActive && <motion.span layoutId="tab-mark" className="absolute top-0 h-[2px] w-8 rounded-full bg-terracotta" transition={{ type: "spring", stiffness: 500, damping: 35 }} />}
                <n.icon className="size-[21px]" strokeWidth={isActive ? 1.9 : 1.5} />
                {n.label}
              </>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  )
}

function GuestBanner() {
  const { data: me } = useMe()
  if (!me?.isGuest) return null
  return (
    <div className="border-b border-rule bg-paper-2/70 px-4 py-2.5 text-[13px] text-ink-2 lg:px-10">
      <span className="font-medium text-ink">Guest passport.</span> Saved in this browser only — clearing it would lose your stamps.{" "}
      <Link to="/signup" className="font-medium text-terracotta-deep underline underline-offset-2">
        Create an account
      </Link>{" "}
      to keep it on every device.
    </div>
  )
}

/** Shows queued offline stamps and sends them as soon as the connection returns. */
function SyncBar() {
  const { data: me } = useMe()
  const online = useOnline()
  const pending = useOutbox(me?.id)
  const failed = pending.filter((p) => p.error)

  useEffect(() => {
    if (!me || !online || pending.length === 0) return
    void outbox
      .flush(me.id, () => {
        void queryClient.invalidateQueries()
      })
      .then(() => {
        if (outbox.forUser(me.id).filter((p) => !p.error).length === 0) toast("Offline stamps synced")
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me?.id, online, pending.length])

  if (online && pending.length === 0) return null
  return (
    <div className="flex items-center gap-2 border-b border-rule bg-paper-2 px-4 py-2 text-[13px] text-ink-2 lg:px-10" role="status">
      {online ? <RefreshCw className="size-3.5 animate-spin" /> : <CloudOff className="size-3.5" />}
      {!online && pending.length === 0 && "You're offline. Browsing what's already loaded."}
      {!online && pending.length > 0 && `${pending.length} stamp${pending.length > 1 ? "s" : ""} saved on this device — will sync when you're back online.`}
      {online && pending.length > 0 && failed.length === 0 && "Syncing your offline stamps…"}
      {failed.length > 0 && (
        <span>
          {failed.length} offline stamp{failed.length > 1 ? "s" : ""} couldn't be saved: {failed[0].error}{" "}
          <button className="underline" onClick={() => failed.forEach((f) => outbox.remove(f.input.id))}>
            Dismiss
          </button>
        </span>
      )}
    </div>
  )
}

function WakingPill() {
  const slow = useSlowRequests()
  return (
    <AnimatePresence>
      {slow && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 12 }}
          className="fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-full border border-rule bg-ivory px-4 py-2 text-[13px] text-ink-2 shadow-[0_10px_30px_-15px_rgb(var(--shadow-ink)/0.5)] lg:bottom-8"
          role="status"
        >
          Warming up the kitchen — the first request after a quiet spell can take up to a minute.
        </motion.div>
      )}
    </AnimatePresence>
  )
}
