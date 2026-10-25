import { Suspense } from "react"
import { NavLink, Outlet, useLocation as useRoute } from "react-router"
import { motion } from "motion/react"
import { Compass, NotebookPen, Search } from "lucide-react"
import { Link } from "react-router"
import { Emblem } from "@/components/layout/Brand"
import { SyncBar, WakingPill } from "@/components/layout/AppShell"
import { useKeyboardOpen, useReducedMotion } from "@/lib/hooks"
import { useMe } from "@/lib/queries"
import { useScrollMemory } from "@/lib/scroll"
import { cn } from "@/lib/utils"

/** Screens that push over the tabs, with their own back button and action bar. */
export const isDetailRoute = (path: string) => path.startsWith("/r/") || path.startsWith("/cuisine/")

export function MobileShell() {
  const route = useRoute()
  useScrollMemory()
  const detail = isDetailRoute(route.pathname)
  const reduced = useReducedMotion()
  return (
    <div className="min-h-dvh">
      {!detail && <GuestLine />}
      <SyncBar />
      <motion.main
        key={route.pathname}
        initial={reduced ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
        style={{ paddingBottom: detail ? 0 : "calc(60px + env(safe-area-inset-bottom) + 28px)" }}
      >
        <Suspense fallback={<div className="min-h-dvh" aria-busy="true" />}>
          <Outlet />
        </Suspense>
      </motion.main>
      {!detail && <TabBar />}
      <WakingPill />
    </div>
  )
}

function GuestLine() {
  const { data: me } = useMe()
  if (!me?.isGuest) return null
  return (
    <div className="border-b border-rule bg-paper-2/70 px-4 pb-2 text-[12.5px] text-ink-2" style={{ paddingTop: "calc(env(safe-area-inset-top) + 8px)" }}>
      <span className="font-medium text-ink">Guest passport</span> · on this browser only.{" "}
      <Link to="/signup" className="font-medium text-terracotta-deep underline underline-offset-2">
        Keep it safe
      </Link>
    </div>
  )
}

const TABS = [
  { to: "/", label: "Discover", end: true },
  { to: "/explore", label: "Explore" },
  { to: "/passport", label: "Passport" },
  { to: "/journal", label: "Journal" },
  { to: "/settings", label: "Profile" },
] as const

/**
 * The tab bar is a strip of the passport's cover: navy, a faint guilloche, gold foil for the
 * page you're on. It slides away while the keyboard is up so it never covers a field.
 */
function TabBar() {
  const keyboard = useKeyboardOpen()
  const { data: me } = useMe()
  const initial = (me?.isGuest ? "G" : (me?.displayName ?? "?")).slice(0, 1).toUpperCase()
  return (
    <nav
      aria-label="Main"
      className={cn(
        "fixed inset-x-0 bottom-0 z-40 bg-cover text-cover-muted transition-transform duration-300 ease-[var(--ease-ink)]",
        keyboard && "pointer-events-none translate-y-full",
      )}
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      aria-hidden={keyboard || undefined}
    >
      <div className="guilloche pointer-events-none absolute inset-0 opacity-35" aria-hidden />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gold/30" aria-hidden />
      <div className="relative mx-auto grid h-[60px] max-w-xl grid-cols-5">
        {TABS.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            end={"end" in t}
            className={({ isActive }) =>
              cn(
                "press relative flex flex-col items-center justify-center gap-[5px] outline-offset-[-4px] transition-colors",
                isActive ? "text-gold" : "text-cover-muted active:text-cover-ink",
              )
            }
          >
            {({ isActive }) => (
              <>
                {isActive && (
                  <motion.span
                    layoutId="tab-ribbon"
                    className="absolute top-0 h-[3px] w-8 rounded-b-full bg-gold"
                    transition={{ type: "spring", stiffness: 520, damping: 38 }}
                    aria-hidden
                  />
                )}
                <TabIcon tab={t.to} active={isActive} initial={initial} />
                <span className="font-mono text-[9.5px] font-medium tracking-[0.13em] uppercase">{t.label}</span>
              </>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  )
}

function TabIcon({ tab, active, initial }: { tab: string; active: boolean; initial: string }) {
  const stroke = active ? 1.9 : 1.5
  switch (tab) {
    case "/":
      return <Compass className="size-[22px]" strokeWidth={stroke} aria-hidden />
    case "/explore":
      return <Search className="size-[21px]" strokeWidth={stroke} aria-hidden />
    case "/passport":
      return <Emblem className={cn("size-[23px]", active ? "text-gold" : "text-cover-muted")} />
    case "/journal":
      return <NotebookPen className="size-[21px]" strokeWidth={stroke} aria-hidden />
    default:
      return (
        <span className={cn("grid size-[22px] place-items-center rounded-full border font-display text-[11.5px] leading-none", active ? "border-gold" : "border-cover-muted/70")} aria-hidden>
          {initial}
        </span>
      )
  }
}
