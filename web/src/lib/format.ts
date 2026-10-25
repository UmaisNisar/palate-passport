export function distance(km: number | null | undefined) {
  if (km == null) return null
  if (km < 1) return `${Math.max(50, Math.round((km * 1000) / 50) * 50)} m`
  return `${km < 10 ? km.toFixed(1) : Math.round(km)} km`
}

export function walkTime(km: number | null | undefined) {
  if (km == null || km > 3) return null
  const minutes = Math.max(1, Math.round((km * 1.25 * 60) / 5)) // street routes ≈ 1.25× straight line
  return `${minutes} min walk`
}

export function price(level: number | null | undefined) {
  if (!level) return null
  return "$".repeat(level)
}

const dateFmt = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" })
const monthFmt = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" })
const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short" })

/** Parses a YYYY-MM-DD date as a local calendar day (no timezone shifts). */
export function parseDay(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number)
  return new Date(y, m - 1, d)
}

export const formatDay = (iso: string) => dateFmt.format(parseDay(iso))
export const formatMonth = (iso: string) => monthFmt.format(parseDay(iso))
export const formatShortDay = (iso: string) => dayFmt.format(parseDay(iso))

export function relativeDay(iso: string) {
  const days = Math.round((startOfToday().getTime() - parseDay(iso).getTime()) / 86_400_000)
  if (days === 0) return "Today"
  if (days === 1) return "Yesterday"
  if (days < 7) return `${days} days ago`
  return formatDay(iso)
}

function startOfToday() {
  const d = new Date()
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

export function greeting(now = new Date()) {
  const h = now.getHours()
  if (h < 5) return "Late night"
  if (h < 12) return "Good morning"
  if (h < 17) return "Good afternoon"
  return "Good evening"
}

export function mealOfDay(now = new Date()) {
  const h = now.getHours()
  if (h < 11) return "breakfast"
  if (h < 15) return "lunch"
  if (h < 22) return "dinner"
  return "a late bite"
}

export function plural(n: number, one: string, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`
}

export function directionsUrl(lat: number, lng: number, name: string) {
  void name
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=walking`
}

export function uuid() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID()
  return "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
    (Number(c) ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(c) / 4)))).toString(16),
  )
}

/** A timestamp (with zone) shown as the viewer's local calendar day. */
export const formatInstant = (iso: string) => dateFmt.format(new Date(iso))
