import { useSyncExternalStore } from "react"
import { api } from "./api"
import type { Place } from "./types"

/**
 * Where discovery is centred. Device location is read once, on request — never watched in the
 * background — and coordinates are rounded to roughly 10 m before they leave the browser.
 * The choice is remembered on this device only; a saved "home" lives in account preferences.
 */
export type LocationSource = "device" | "home" | "manual" | "default"

export interface LocationState {
  source: LocationSource
  label: string
  detail: string | null
  lat: number
  lng: number
  status: "idle" | "locating" | "denied" | "unavailable"
}

const KEY = "pp.location"
const GUESS = "pp.startGuess"
export const DEFAULT_LOCATION: LocationState = {
  source: "default",
  label: "Downtown Toronto",
  detail: "Default starting point",
  lat: 43.651,
  lng: -79.381,
  status: "idle",
}

/** Before anyone chooses: the city we guessed for this device last time, else Toronto. */
function startingPoint(): LocationState {
  try {
    const raw = localStorage.getItem(GUESS)
    if (raw) {
      const g = JSON.parse(raw) as Place
      if (typeof g.lat === "number" && typeof g.lng === "number") return { ...DEFAULT_LOCATION, label: g.label, detail: g.detail, lat: g.lat, lng: g.lng }
    }
  } catch {
    /* storage unavailable */
  }
  return DEFAULT_LOCATION
}

function load(): LocationState {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const s = JSON.parse(raw) as LocationState
      if (typeof s.lat === "number" && typeof s.lng === "number") return { ...s, status: "idle" }
    }
  } catch {
    /* storage unavailable: fall back to default */
  }
  return startingPoint()
}

let state: LocationState = load()
const listeners = new Set<() => void>()

function set(next: Partial<LocationState>) {
  state = { ...state, ...next }
  try {
    if (state.source !== "default") localStorage.setItem(KEY, JSON.stringify({ ...state, status: "idle" }))
  } catch {
    /* ignore */
  }
  for (const l of listeners) l()
}

const round = (n: number) => Math.round(n * 10000) / 10000

export const location = {
  get: () => state,
  hasChosen: () => state.source !== "default",
  setPlace(place: Place, source: LocationSource = "manual") {
    set({ source, label: place.label, detail: place.detail, lat: round(place.lat), lng: round(place.lng), status: "idle" })
  },
  reset() {
    try {
      localStorage.removeItem(KEY)
    } catch {
      /* ignore */
    }
    state = startingPoint()
    for (const l of listeners) l()
  },
  /** One-shot browser geolocation. Resolves true when a position was obtained. */
  requestDevice(): Promise<boolean> {
    if (!("geolocation" in navigator)) {
      set({ status: "unavailable" })
      return Promise.resolve(false)
    }
    set({ status: "locating" })
    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const lat = round(pos.coords.latitude)
          const lng = round(pos.coords.longitude)
          set({ source: "device", lat, lng, label: "Near you", detail: null, status: "idle" })
          resolve(true)
          try {
            const place = await api.get<Place | undefined>("/geocode/reverse", { lat, lng })
            if (place && state.source === "device") set({ label: place.label, detail: place.detail })
          } catch {
            /* the label is a nicety; the coordinates are what matter */
          }
        },
        (err) => {
          set({ status: err.code === err.PERMISSION_DENIED ? "denied" : "unavailable" })
          resolve(false)
        },
        { enableHighAccuracy: false, timeout: 12000, maximumAge: 5 * 60 * 1000 },
      )
    })
  },
}

/**
 * Until someone shares a location or picks one, start them in the nearest city we cover rather
 * than always Toronto: a rough, city-level guess from their network (or, failing that, their time
 * zone). Asked once a session; never stored on the server; any real choice replaces it.
 */
export function guessStartingCity() {
  if (state.source !== "default") return
  try {
    if (sessionStorage.getItem(GUESS)) return
    sessionStorage.setItem(GUESS, "1")
  } catch {
    /* ask anyway */
  }
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
  api
    .get<Place | undefined>("/whereabouts", { tz, lang: navigator.language })
    .then((p) => {
      if (!p) return
      try {
        localStorage.setItem(GUESS, JSON.stringify(p))
      } catch {
        /* this session only */
      }
      if (state.source !== "default" || (state.lat === round(p.lat) && state.lng === round(p.lng))) return
      state = { ...DEFAULT_LOCATION, label: p.label, detail: p.detail, lat: round(p.lat), lng: round(p.lng) }
      for (const l of listeners) l()
    })
    .catch(() => {
      /* keep the default */
    })
}

export function useLocationState() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => state,
  )
}

/** Wall-clock time without a zone, used for "open now" near the user. */
export function localTime() {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

export function todayIso() {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
