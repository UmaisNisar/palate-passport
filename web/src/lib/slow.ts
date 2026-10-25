import { useSyncExternalStore } from "react"

/**
 * Counts in-flight requests and flags when any has been running for a while, so the UI can
 * say "waking up" instead of looking frozen while a sleeping server starts.
 */
let inflight = 0
let slow = false
let timer: ReturnType<typeof setTimeout> | null = null
const listeners = new Set<() => void>()

function emit() {
  for (const l of listeners) l()
}

export const slowRequests = {
  track() {
    inflight++
    if (!timer) {
      timer = setTimeout(() => {
        if (inflight > 0) {
          slow = true
          emit()
        }
      }, 3500)
    }
    let finished = false
    return () => {
      if (finished) return
      finished = true
      inflight--
      if (inflight === 0) {
        if (timer) clearTimeout(timer)
        timer = null
        if (slow) {
          slow = false
          emit()
        }
      }
    }
  },
}

export function useSlowRequests() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => slow,
  )
}
