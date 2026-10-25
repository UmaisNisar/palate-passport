import { useEffect, useLayoutEffect } from "react"
import { useLocation, useNavigationType } from "react-router"

const positions = new Map<string, number>()

/**
 * Back and forward return to where you were on the page; new navigations start at the top.
 * Positions are kept per history entry, so returning to a list after opening a place lands
 * on the same card.
 */
export function useScrollMemory() {
  const route = useLocation()
  const type = useNavigationType()

  useEffect(() => {
    if ("scrollRestoration" in history) history.scrollRestoration = "manual"
    let frame = 0
    const save = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => positions.set(route.key, window.scrollY))
    }
    window.addEventListener("scroll", save, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener("scroll", save)
    }
  }, [route.key])

  useLayoutEffect(() => {
    const target = type === "POP" ? (positions.get(route.key) ?? 0) : 0
    if (target === 0) {
      window.scrollTo({ top: 0 })
      return
    }
    // Content from the cache renders straight away, but give images and lists a moment to reach full height.
    let tries = 0
    let frame = 0
    const attempt = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight
      window.scrollTo({ top: Math.min(target, max) })
      if (max < target && tries++ < 40) frame = requestAnimationFrame(attempt)
    }
    attempt()
    return () => cancelAnimationFrame(frame)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.key])
}
