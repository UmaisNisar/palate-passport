import { Suspense, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react"
import { NavLink, Outlet, useLocation as useRoute, useNavigate } from "react-router"
import { animate, motion, motionValue, useMotionValue, useTransform, useVelocity } from "motion/react"
import { Compass, NotebookPen, Search } from "lucide-react"
import { Link } from "react-router"
import { Emblem } from "@/components/layout/Brand"
import { SyncBar, WakingPill } from "@/components/layout/AppShell"
import { haptic, useKeyboardOpen, useReducedMotion } from "@/lib/hooks"
import { useMe } from "@/lib/queries"
import { useScrollMemory } from "@/lib/scroll"
import { cn } from "@/lib/utils"
import { canRefract, Refraction, useElementSize, useSettled, useToneBeneath } from "./glass"

/** Screens that push over the tabs, with their own back button and action bar. */
export const isDetailRoute = (path: string) => path.startsWith("/r/") || path.startsWith("/cuisine/")

export function MobileShell() {
  const route = useRoute()
  const navigate = useNavigate()
  useScrollMemory()
  const detail = isDetailRoute(route.pathname)
  const reduced = useReducedMotion()
  const index = tabIndex(route.pathname)
  // Which way we moved between tabs, so the new page slides in from that side.
  const [travel, setTravel] = useState({ path: route.pathname, index, dir: 0 })
  if (travel.path !== route.pathname)
    setTravel({ path: route.pathname, index, dir: index >= 0 && travel.index >= 0 ? Math.sign(index - travel.index) : 0 })
  // The map view is a fixed layer; a transform on the page would carry it along mid-slide.
  const mapView = route.pathname === "/explore" && new URLSearchParams(route.search).get("view") === "map"
  const swiping = useTabSwipe({ enabled: !detail && index >= 0 && !mapView, index, reduced, onSwitch: (to) => navigate(TABS[to].to) })
  return (
    <div className="min-h-dvh">
      {!detail && <GuestLine />}
      <SyncBar />
      <motion.div style={{ x: swiping.x }} className="touch-pan-y" {...swiping.handlers}>
        <motion.main
          key={route.pathname}
          initial={reduced ? false : { opacity: 0, x: mapView ? 0 : travel.dir * 32 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.24, ease: [0.2, 0.8, 0.2, 1] }}
          style={{ paddingBottom: detail ? 0 : "calc(var(--nav-clear) + 24px)" }}
        >
          <Suspense fallback={<div className="min-h-dvh" aria-busy="true" />}>
            <Outlet />
          </Suspense>
        </motion.main>
      </motion.div>
      <TabBar away={detail} />
      <WakingPill />
    </div>
  )
}

// How far a swipe across the page has dragged towards the next tab (−1…1), shared with the tab
// bar so its lens travels with the finger. Only read while a swipe is live.
const swipe = motionValue(0)
const swipeLive = { on: false }

/** Things that own a sideways drag themselves: fields, sliders, the map, anything that scrolls sideways. */
function ownsSidewaysDrag(target: EventTarget | null) {
  for (let e = target instanceof Element ? target : null; e && e !== document.body; e = e.parentElement) {
    if (e.matches("input, textarea, select, [contenteditable='true'], [role='slider'], .maplibregl-map, [data-no-swipe]")) return true
    const s = getComputedStyle(e)
    if ((s.overflowX === "auto" || s.overflowX === "scroll") && e.scrollWidth > e.clientWidth + 1) return true
  }
  return false
}

/**
 * Swipe sideways across a tab's page to reach the neighbouring tab, as in native tabbed apps. The
 * page follows the finger with some resistance (more at the first and last tab, where there's
 * nowhere to go) and the tab bar's lens travels along; letting go past about a quarter of the
 * screen, or with a flick, switches. Vertical scrolling, sideways rails, the map and the phone's
 * own edge-swipe gestures keep priority: the page only claims a drag that is clearly horizontal,
 * starts away from the screen edges, and touches nothing that drags sideways itself.
 */
function useTabSwipe({ enabled, index, reduced, onSwitch }: { enabled: boolean; index: number; reduced: boolean; onSwitch: (to: number) => void }) {
  const x = useMotionValue(0)
  const g = useRef<{ id: number; x0: number; y0: number; t0: number; horizontal: boolean } | null>(null)
  const settle = () => {
    const spring = reduced ? { duration: 0 } : ({ type: "spring", stiffness: 520, damping: 42 } as const)
    animate(x, 0, spring)
    animate(swipe, 0, { ...spring, onComplete: () => (swipeLive.on = false) })
  }
  const handlers = {
    onPointerDown: (e: React.PointerEvent) => {
      if (!enabled || e.pointerType !== "touch" || !e.isPrimary) return
      if (e.clientX < 24 || e.clientX > window.innerWidth - 24) return
      if (document.querySelector('[role="dialog"]') || ownsSidewaysDrag(e.target)) return
      g.current = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: e.timeStamp, horizontal: false }
    },
    onPointerMove: (e: React.PointerEvent) => {
      const s = g.current
      if (!s || s.id !== e.pointerId) return
      const dx = e.clientX - s.x0
      const dy = e.clientY - s.y0
      if (!s.horizontal) {
        if (Math.hypot(dx, dy) < 10) return
        if (Math.abs(dx) < Math.abs(dy) * 1.4) {
          g.current = null
          return
        }
        s.horizontal = true
        swipeLive.on = true
      }
      const end = (dx > 0 && index === 0) || (dx < 0 && index === TABS.length - 1)
      x.set(dx * (end ? 0.12 : 0.35))
      if (!end) swipe.set(Math.max(-1, Math.min(1, -dx / window.innerWidth)))
    },
    onPointerUp: (e: React.PointerEvent) => {
      const s = g.current
      if (!s || s.id !== e.pointerId) return
      g.current = null
      if (!s.horizontal) return
      const dx = e.clientX - s.x0
      const speed = Math.abs(dx) / Math.max(1, e.timeStamp - s.t0)
      const to = index + (dx < 0 ? 1 : -1)
      const far = Math.abs(dx) > window.innerWidth * 0.26 || (Math.abs(dx) > 48 && speed > 0.45)
      if (far && to >= 0 && to < TABS.length) {
        haptic(8)
        // Hand the lens to the tab bar as it is, mid-drag; it glides on to the new tab from there.
        swipeLive.on = false
        swipe.jump(0)
        x.jump(0)
        onSwitch(to)
      } else settle()
    },
    // The browser took the gesture (a sideways rail, a scroll): put everything back.
    onPointerCancel: () => {
      if (!g.current) return
      const was = g.current.horizontal
      g.current = null
      if (was) settle()
    },
  }
  return { x, handlers }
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
 * The tab bar is a capsule of liquid glass floating over the page. A lens sits under the page
 * you're on and slides to the next one on a spring, stretching with its speed. Press the bar and
 * the lens lifts into a clear drop under your finger; drag along the bar and it follows, ticking
 * at each tab, and lets go onto the tab you release on, as on iOS.
 *
 * The bar steps below the screen edge on detail pages (they carry their own action bar) and while
 * the keyboard is up, and at no other time: it never hides on scroll, so it is always where the
 * thumb left it. Its glass goes dark over photographs and light over the page.
 */
function TabBar({ away }: { away: boolean }) {
  const route = useRoute()
  const navigate = useNavigate()
  const reduced = useReducedMotion()
  const keyboard = useKeyboardOpen()
  const hidden = away || keyboard
  const { data: me } = useMe()
  const initial = (me?.isGuest ? "G" : (me?.displayName ?? "?")).slice(0, 1).toUpperCase()
  const index = tabIndex(route.pathname)

  const bar = useRef<HTMLElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const emblem = useRef<HTMLSpanElement>(null)
  const size = useElementSize(bar)
  const compact = useCompactOnScroll(route.pathname)
  const tone = useToneBeneath(bar, !hidden)
  const [refract] = useState(canRefract)
  const [slot, setSlot] = useState(0)
  // The refraction maps follow the bar's size once it has settled, not on every frame of a resize.
  const glass = useSettled(size)
  const lensW = useSettled(slot)
  useLayoutEffect(() => {
    const el = track.current
    if (!el) return
    const measure = () => setSlot(el.clientWidth / TABS.length)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // The lens moves on a spring; its speed stretches it sideways and thins it a touch, and a press
  // lifts it (a little wider, taller than the bar) until the finger lets go.
  const x = useMotionValue(0)
  const lift = useMotionValue(0)
  const speed = useVelocity(x)
  const stretch = useTransform(speed, [-2600, 0, 2600], [0.2, 0, 0.2])
  const scaleX = useTransform(() => 1 + (reduced ? 0 : stretch.get()) + lift.get() * 0.14)
  const scaleY = useTransform(() => 1 - (reduced ? 0 : stretch.get() / 2) + lift.get() * 0.24)
  const glide = { type: "spring", stiffness: 520, damping: 38, mass: 0.9 } as const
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
    const run = animate(x, index * slot, glide)
    // The crest settles as if pressed, once, when the passport is opened from the bar.
    if (TABS[index].to === "/passport" && emblem.current)
      animate(emblem.current, { rotate: [-12, 0], scale: [0.86, 1] }, { type: "spring", stiffness: 420, damping: 18 })
    return () => run.stop()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, slot, reduced, hidden, x])

  // A swipe across the page carries the lens along with it.
  useEffect(
    () =>
      swipe.on("change", (v) => {
        if (swipeLive.on && slot && index >= 0) x.set((index + v) * slot)
      }),
    [index, slot, x],
  )

  // Press and drag. A tap is left to the link (so keyboards and screen readers work the same);
  // once the finger travels, the bar captures it and navigates on release.
  const [hover, setHover] = useState<number | null>(null)
  const press = useRef<{ id: number; x0: number; dragging: boolean; at: number } | null>(null)
  const swallowClick = useRef(false)
  const centreAt = (clientX: number) => {
    const r = track.current!.getBoundingClientRect()
    return Math.min(Math.max(clientX - r.left - slot / 2, 0), slot * (TABS.length - 1))
  }
  const settle = (to: number) => {
    animate(lift, 0, reduced ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 32 })
    animate(x, to * slot, reduced ? { duration: 0 } : glide)
    setHover(null)
  }

  return (
    <nav
      ref={bar}
      aria-label="Main"
      className="pp-glass pp-float pp-nav"
      data-tone={tone}
      data-hidden={hidden}
      data-lifted={hover !== null}
      data-compact={compact.on}
      onFocus={compact.open}
      aria-hidden={hidden || undefined}
      inert={hidden || undefined}
      style={refract ? ({ "--g-filter": "url(#pp-nav-glass)", "--lens-filter": "url(#pp-lens-glass)" } as CSSProperties) : undefined}
      onPointerDown={(e) => {
        if (e.button !== 0 || !slot || hidden) return
        const at = Math.round(centreAt(e.clientX) / slot)
        press.current = { id: e.pointerId, x0: e.clientX, dragging: false, at }
        animate(lift, 1, reduced ? { duration: 0 } : { type: "spring", stiffness: 520, damping: 30 })
        animate(x, centreAt(e.clientX), reduced ? { duration: 0 } : { type: "spring", stiffness: 700, damping: 44 })
        setHover(at)
      }}
      onPointerMove={(e) => {
        const p = press.current
        if (!p || p.id !== e.pointerId) return
        if (!p.dragging) {
          if (Math.abs(e.clientX - p.x0) < 8) return
          p.dragging = true
          x.stop()
          bar.current?.setPointerCapture?.(e.pointerId)
        }
        const c = centreAt(e.clientX)
        x.set(c)
        const at = Math.round(c / slot)
        if (at !== p.at) {
          p.at = at
          haptic(6)
          setHover(at)
        }
      }}
      onPointerUp={(e) => {
        const p = press.current
        if (!p || p.id !== e.pointerId) return
        press.current = null
        settle(p.at)
        if (p.dragging) {
          // The click that follows a drag isn't a tap on whatever ended up under the finger.
          swallowClick.current = true
          window.setTimeout(() => (swallowClick.current = false), 60)
          if (p.at !== index) navigate(TABS[p.at].to)
        }
      }}
      onPointerCancel={() => {
        press.current = null
        settle(index)
      }}
      onClickCapture={(e) => {
        if (swallowClick.current) {
          e.preventDefault()
          e.stopPropagation()
          swallowClick.current = false
        }
      }}
    >
      {refract && (
        <>
          <Refraction id="pp-nav-glass" w={glass.w} h={glass.h} bezel={18} depth={12} blur={4} />
          <Refraction id="pp-lens-glass" w={lensW} h={glass.h - 8} bezel={12} depth={3} zoom={1.18} blur={0} saturate={1.2} />
        </>
      )}
      <div ref={track} className="absolute inset-y-0 right-1 left-1 grid grid-cols-5">
        <motion.span
          className="pp-nav-lens"
          data-lifted={hover !== null}
          style={{ width: slot, x, scaleX, scaleY, opacity: index < 0 || !slot ? 0 : 1 }}
          aria-hidden
        />
        {TABS.map((t, i) => {
          const on = hover !== null ? i === hover : i === index
          return (
            <NavLink
              key={t.to}
              to={t.to}
              end={"end" in t}
              className="pp-nav-tab"
              data-on={on}
              draggable={false}
              onClick={(e) => {
                // Tapping the page you're on takes you to its top, as native tab bars do.
                if (i === index && route.pathname === t.to) {
                  e.preventDefault()
                  window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" })
                }
              }}
            >
              <span className="pp-nav-icon">
                <span className="grid place-items-center" ref={t.to === "/passport" ? emblem : undefined}>
                  <TabIcon tab={t.to} active={on} initial={initial} />
                </span>
              </span>
              <span className="pp-nav-label">{t.label}</span>
            </NavLink>
          )
        })}
      </div>
    </nav>
  )
}

/**
 * Tucks the bar in once the page has moved down a little way and opens it again on the way back
 * up, near the top, on a new page, or when focus enters it. Small wobbles are ignored.
 */
function useCompactOnScroll(path: string) {
  const [on, setOn] = useState(false)
  const [seen, setSeen] = useState(path)
  if (seen !== path) {
    setSeen(path)
    setOn(false)
  }
  useEffect(() => {
    let last = window.scrollY
    let lastHeight = window.innerHeight
    let travel = 0
    let frame = 0
    const check = () => {
      frame = 0
      const max = document.documentElement.scrollHeight - window.innerHeight
      // The rubber-band past either end springs back on its own; read the position within the page.
      const y = Math.min(Math.max(window.scrollY, 0), Math.max(max, 0))
      const d = y - last
      last = y
      if (y < 48) {
        travel = 0
        setOn(false)
        return
      }
      // Movement that isn't the person scrolling: the browser's toolbars coming and going resize
      // the screen, and reaching the end of the page brings Safari's back. Either nudges the page
      // up a little; neither should open the bar.
      if (window.innerHeight !== lastHeight || (y >= max - 4 && d <= 0)) {
        lastHeight = window.innerHeight
        travel = 0
        return
      }
      travel = Math.sign(d) === Math.sign(travel) ? travel + d : d
      if (travel > 28) setOn(true)
      else if (travel < -18) setOn(false)
    }
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(check)
    }
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener("scroll", onScroll)
    }
  }, [])
  return { on, open: () => setOn(false) }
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
