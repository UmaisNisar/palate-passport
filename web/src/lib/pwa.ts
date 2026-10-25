import { useSyncExternalStore } from "react"

/**
 * Putting Palate Passport on the home screen (or in its own window on a laptop).
 * The platforms really do differ, so this says which way applies:
 *
 * - "prompt":  Chrome, Edge, Samsung Internet. The browser fires `beforeinstallprompt` once the
 *              app qualifies; we keep the event and replay it from our own button — one tap.
 * - "ios":     Safari (and every other iOS browser) has no install API. All anyone can do is
 *              point at Share → Add to Home Screen.
 * - "android": Chrome and friends on Android before (or after a dismissed) install event: the
 *              browser's ⋮ menu still installs.
 * - "menu":    Firefox on Android installs from its menu, without an event.
 * - null:      Already installed, or a browser that can't install web apps.
 */
type InstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>
}

export type InstallWay = "prompt" | "ios" | "android" | "menu" | null

let deferred: InstallPromptEvent | null = null
let installedNow = false
let listening = false
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

/** Starts listening as early as possible — Chrome fires the event once, shortly after load. */
export function listenForInstall() {
  if (listening || typeof window === "undefined") return
  listening = true
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault() // Ours to offer at a good moment, not the browser's mini-infobar.
    deferred = e as InstallPromptEvent
    emit()
  })
  window.addEventListener("appinstalled", () => {
    installedNow = true
    deferred = null
    emit()
  })
}

export function isStandalone() {
  if (typeof window === "undefined") return false
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: window-controls-overlay)").matches ||
    (navigator as { standalone?: boolean }).standalone === true
  )
}

export interface InstallEnv {
  ua: string
  maxTouchPoints: number
  standalone: boolean
  installed: boolean
  hasPrompt: boolean
}

/** The decision itself, on plain values so it can be tested. */
export function detectInstallWay(env: InstallEnv): InstallWay {
  if (env.installed || env.standalone) return null
  if (env.hasPrompt) return "prompt"
  // iPadOS reports itself as a Mac; touch gives it away.
  if (/iPhone|iPad|iPod/.test(env.ua) || (/Macintosh/.test(env.ua) && env.maxTouchPoints > 1)) return "ios"
  if (/Android/.test(env.ua)) return /Firefox\//.test(env.ua) ? "menu" : "android"
  return null
}

/**
 * Whether this is Safari 26 or later, where Share moved off the toolbar into the ••• menu.
 * Safari 26 freezes the OS in its user agent at 18_6, so its own `Version/` is what tells.
 */
export function shareIsInMenu(ua: string): boolean {
  const safari = ua.match(/Version\/(\d+)/)
  if (safari) return Number(safari[1]) >= 26
  const os = ua.match(/OS (\d+)_/)
  return !!os && Number(os[1]) >= 26
}

function way(): InstallWay {
  if (typeof window === "undefined") return null
  return detectInstallWay({ ua: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints, standalone: isStandalone(), installed: installedNow, hasPrompt: !!deferred })
}

function subscribe(listener: () => void) {
  listenForInstall()
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** How this browser installs the app, if it can and hasn't yet. */
export function useInstallWay(): InstallWay {
  return useSyncExternalStore(subscribe, way, () => null)
}

/** True once installed from this tab, so the Profile row can go. */
export function useInstalledNow(): boolean {
  return useSyncExternalStore(subscribe, () => installedNow, () => false)
}

/** Shows the browser's own install dialog. True if the person accepted. */
export async function promptInstall(): Promise<boolean> {
  const event = deferred
  if (!event) return false
  // Single use: Chrome fires a fresh event later if the app still qualifies.
  deferred = null
  emit()
  await event.prompt()
  const { outcome } = await event.userChoice
  return outcome === "accepted"
}

// ── When to ask ─────────────────────────────────────────────────────────────

const VISITS_KEY = "pp.visits"
const SESSION_KEY = "pp.visitCounted"
const EARNED_KEY = "pp.installEarned"
const SNOOZE_KEY = "pp.installSnoozedUntil"
const SNOOZE_MS = 14 * 24 * 60 * 60 * 1000

/** Counts visits (a new tab or app launch is a new one). Asking on someone's very first visit is too soon. */
export function countVisit(): number {
  try {
    let n = Number(localStorage.getItem(VISITS_KEY) ?? 0) || 0
    if (!sessionStorage.getItem(SESSION_KEY)) {
      sessionStorage.setItem(SESSION_KEY, "1")
      n += 1
      localStorage.setItem(VISITS_KEY, String(n))
    }
    return n
  } catch {
    // No storage (private mode): treat it as a first visit and don't ask.
    return 1
  }
}

/** The first stamp earns the ask. */
export function markInstallMoment() {
  try {
    localStorage.setItem(EARNED_KEY, "1")
  } catch {
    /* then it waits for a later visit */
  }
}

export function installMomentEarned(): boolean {
  try {
    return localStorage.getItem(EARNED_KEY) === "1"
  } catch {
    return false
  }
}

/** "Not now" means not for two weeks. */
export function snoozeInstall() {
  try {
    localStorage.setItem(SNOOZE_KEY, String(Date.now() + SNOOZE_MS))
  } catch {
    /* private mode: it may ask again next time, which is fine */
  }
}

export function installSnoozed(now = Date.now()): boolean {
  try {
    return Number(localStorage.getItem(SNOOZE_KEY) ?? 0) > now
  } catch {
    return false
  }
}

/**
 * The rule, on plain values. Never on a first visit with nothing stamped; after the first stamp,
 * or on a later visit. Not for guests on iOS: an installed app there gets its own storage, so a
 * guest passport (kept in this browser) wouldn't come along.
 */
export function readyToAskInstall(s: { visits: number; earned: boolean; way: InstallWay; guest: boolean }): boolean {
  if (!s.way) return false
  if (s.guest && s.way === "ios") return false
  return s.visits >= 2 || s.earned
}
