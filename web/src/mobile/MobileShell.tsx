import { Suspense, useLayoutEffect, useRef, useState } from "react"
import { NavLink, Outlet, useLocation as useRoute } from "react-router"
import { animate, motion, useMotionValue, useTransform, useVelocity } from "motion/react"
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
        style={{ paddingBottom: detail ? 0 : "calc(var(--nav-clear) + 24px)" }}
      >
        <Suspense fallback={<div className="min-h-dvh" aria-busy="true" />}>
          <Outlet />
        </Suspense>
      </motion.main>
      <TabBar away={detail} />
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

const tabIndex = (path: string) => TABS.findIndex((t) => ("end" in t ? path === t.to : path === t.to || path.startsWith(`${t.to}/`)))

/**
 * The tab bar is a pill of glass floating over the page. A lens slides to the page you're on,
 * stretching a little with its speed and settling like liquid. The bar steps below the screen
 * edge on detail pages (they carry their own action bar) and while the keyboard is up, and at
 * no other time: it never hides on scroll, so it is always where the thumb left it.
 */
function TabBar({ away }: { away: boolean }) {
  const route = useRoute()
  const reduced = useReducedMotion()
  const keyboard = useKeyboardOpen()
  const hidden = away || keyboard
  const { data: me } = useMe()
  const initial = (me?.isGuest ? "G" : (me?.displayName ?? "?")).slice(0, 1).toUpperCase()
  const index = tabIndex(route.pathname)

  const track = useRef<HTMLDivElement>(null)
  const emblem = useRef<HTMLSpanElement>(null)
  const [slot, setSlot] = useState(0)
  useLayoutEffect(() => {
    const el = track.current
    if (!el) return
    const measure = () => setSlot(el.clientWidth / TABS.length)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // The lens moves on a spring; its speed stretches it sideways and thins it a touch.
  const x = useMotionValue(0)
  const speed = useVelocity(x)
  const stretch = useTransform(speed, [-2600, 0, 2600], [1.2, 1, 1.2])
  const thin = useTransform(speed, [-2600, 0, 2600], [0.9, 1, 0.9])
  const placed = useRef({ slot: 0, index: -1 })
  useLayoutEffect(() => {
    if (!slot || index < 0) return
    const last = placed.current
    placed.current = { slot, index }
    // First paint, a rotated phone, or no motion wanted: just be there.
    if (last.index < 0 || last.slot !== slot || reduced || hidden) {
      x.jump(index * slot)
      return
    }
    if (last.index === index) return
    const glide = animate(x, index * slot, { type: "spring", stiffness: 520, damping: 38, mass: 0.9 })
    // The crest settles as if pressed, once, when the passport is opened from the bar.
    if (TABS[index].to === "/passport" && emblem.current)
      animate(emblem.current, { rotate: [-12, 0], scale: [0.86, 1] }, { type: "spring", stiffness: 420, damping: 18 })
    return () => glide.stop()
  }, [index, slot, reduced, hidden, x])

  return (
    <nav aria-label="Main" className="pp-nav" data-hidden={hidden} aria-hidden={hidden || undefined} inert={hidden || undefined}>
      <div ref={track} className="absolute inset-y-0 right-1 left-1 grid grid-cols-5">
        <motion.span
          className="pp-nav-lens"
          style={{ width: slot, x, scaleX: reduced ? 1 : stretch, scaleY: reduced ? 1 : thin, opacity: index < 0 || !slot ? 0 : 1 }}
          aria-hidden
        />
        {TABS.map((t, i) => (
          <NavLink
            key={t.to}
            to={t.to}
            end={"end" in t}
            className="pp-nav-tab"
            onClick={(e) => {
              // Tapping the page you're on takes you to its top, as native tab bars do.
              if (i === index && route.pathname === t.to) {
                e.preventDefault()
                window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" })
              }
            }}
          >
            {({ isActive }) => (
              <>
                <span className="pp-nav-icon">
                  <span className="grid place-items-center" ref={t.to === "/passport" ? emblem : undefined}>
                    <TabIcon tab={t.to} active={isActive} initial={initial} />
                  </span>
                </span>
                <span className="text-[11px] leading-none font-medium tracking-[0.01em]">{t.label}</span>
              </>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  )
}

function TabIcon({ tab, active, initial }: { tab: string; active: boolean; initial: string }) {
  const stroke = active ? 2 : 1.6
  switch (tab) {
    case "/":
      return <Compass className="size-[22px]" strokeWidth={stroke} aria-hidden />
    case "/explore":
      return <Search className="size-[21px]" strokeWidth={stroke} aria-hidden />
    case "/passport":
      return <Emblem className="size-[23px] text-current" />
    case "/journal":
      return <NotebookPen className="size-[21px]" strokeWidth={stroke} aria-hidden />
    default:
      return (
        <span className={cn("grid size-[22px] place-items-center rounded-full border-[1.5px] border-current font-display text-[11.5px] leading-none", !active && "opacity-80")} aria-hidden>
          {initial}
        </span>
      )
  }
}
