import { useEffect, useState, useSyncExternalStore } from "react"

export function useMediaQuery(query: string) {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(query)
      m.addEventListener("change", cb)
      return () => m.removeEventListener("change", cb)
    },
    () => window.matchMedia(query).matches,
    () => false,
  )
}

export const useIsDesktop = () => useMediaQuery("(min-width: 1024px)")
export const useReducedMotion = () => useMediaQuery("(prefers-reduced-motion: reduce)")

export function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

export function useOnline() {
  return useSyncExternalStore(
    (cb) => {
      window.addEventListener("online", cb)
      window.addEventListener("offline", cb)
      return () => {
        window.removeEventListener("online", cb)
        window.removeEventListener("offline", cb)
      }
    },
    () => navigator.onLine,
    () => true,
  )
}

/** A short, tasteful tick on devices that support it; silent elsewhere. */
export function haptic(pattern: number | number[] = 12) {
  try {
    navigator.vibrate?.(pattern)
  } catch {
    /* unsupported */
  }
}

// ── Mobile ──────────────────────────────────────────────────────────────────

export const useIsCoarse = () => useMediaQuery("(pointer: coarse)")

let vvSnapshot = { height: 0, offsetTop: 0 }
function readViewport() {
  const vv = typeof window !== "undefined" ? window.visualViewport : null
  const height = Math.round(vv?.height ?? window.innerHeight)
  const offsetTop = Math.round(vv?.offsetTop ?? 0)
  if (height !== vvSnapshot.height || offsetTop !== vvSnapshot.offsetTop) vvSnapshot = { height, offsetTop }
  return vvSnapshot
}

/**
 * The part of the screen not covered by the on-screen keyboard. Full-screen mobile layers size
 * themselves to it so their footer actions sit just above the keyboard instead of under it.
 */
export function useVisualViewport() {
  return useSyncExternalStore(
    (cb) => {
      const vv = window.visualViewport
      vv?.addEventListener("resize", cb)
      vv?.addEventListener("scroll", cb)
      window.addEventListener("resize", cb)
      return () => {
        vv?.removeEventListener("resize", cb)
        vv?.removeEventListener("scroll", cb)
        window.removeEventListener("resize", cb)
      }
    },
    readViewport,
    () => vvSnapshot,
  )
}

const isEditable = (el: Element | null) =>
  !!el && (el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !["checkbox", "radio", "range", "button", "submit", "file", "date"].includes(el.type)) || (el as HTMLElement).isContentEditable)

/** True while a text field has focus on a touch device, i.e. while the keyboard is (about to be) up. */
export function useKeyboardOpen() {
  const coarse = useIsCoarse()
  const focused = useSyncExternalStore(
    (cb) => {
      document.addEventListener("focusin", cb)
      document.addEventListener("focusout", cb)
      return () => {
        document.removeEventListener("focusin", cb)
        document.removeEventListener("focusout", cb)
      }
    },
    () => isEditable(document.activeElement),
    () => false,
  )
  return coarse && focused
}

/** Calls back once when the element scrolls into view (used for "load more" sentinels). */
export function useOnVisible<T extends Element>(onVisible: () => void, enabled = true) {
  const [node, setNode] = useState<T | null>(null)
  useEffect(() => {
    if (!node || !enabled) return
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && onVisible(), { rootMargin: "400px 0px" })
    io.observe(node)
    return () => io.disconnect()
  }, [node, enabled, onVisible])
  return setNode
}

/**
 * True while a sticky element is pinned with content scrolled underneath it, i.e. when it sits
 * lower than where it would be in the normal flow. False at the top of the page. Pass the returned
 * setter as the element's ref.
 */
export function useStuck<T extends HTMLElement>() {
  const [el, setEl] = useState<T | null>(null)
  const [stuck, setStuck] = useState(false)
  useEffect(() => {
    if (!el) return
    let frame = 0
    const check = () => {
      frame = 0
      const top = el.getBoundingClientRect().top
      const margin = parseFloat(getComputedStyle(el).marginTop) || 0
      const prev = el.previousElementSibling
      const parent = el.parentElement
      const flow = prev ? prev.getBoundingClientRect().bottom + margin : parent ? parent.getBoundingClientRect().top + (parseFloat(getComputedStyle(parent).paddingTop) || 0) + margin : top
      setStuck(top - flow > 0.5)
    }
    const queue = () => {
      if (!frame) frame = requestAnimationFrame(check)
    }
    check()
    document.addEventListener("scroll", queue, { passive: true, capture: true })
    window.addEventListener("resize", queue)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener("scroll", queue, { capture: true })
      window.removeEventListener("resize", queue)
    }
  }, [el])
  return [setEl, stuck] as const
}
