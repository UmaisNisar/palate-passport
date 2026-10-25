import { useSyncExternalStore } from "react"
import { slowRequests } from "./slow"

/**
 * Whether the last request got through. The browser's online flag misses connections that are
 * up but going nowhere (and the server being unreachable), so requests report what they saw.
 */
let unreachable = false
const reachListeners = new Set<() => void>()
function setUnreachable(v: boolean) {
  if (v === unreachable) return
  unreachable = v
  reachListeners.forEach((l) => l())
}
export function useUnreachable() {
  return useSyncExternalStore(
    (l) => {
      reachListeners.add(l)
      return () => void reachListeners.delete(l)
    },
    () => unreachable,
    () => false,
  )
}

export class ApiError extends Error {
  status: number
  errors: Record<string, string[]> | null

  constructor(status: number, message: string, errors: Record<string, string[]> | null = null) {
    super(message)
    this.status = status
    this.errors = errors
  }

  /** True when the request never reached the server (offline, DNS, CORS, abort). */
  get isNetwork() {
    return this.status === 0
  }

  field(name: string) {
    return this.errors?.[name]?.[0] ?? this.errors?.[name.charAt(0).toUpperCase() + name.slice(1)]?.[0]
  }
}

type Query = Record<string, string | number | boolean | null | undefined | string[]>

export function qs(params: Query) {
  const sp = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0)) continue
    sp.set(k, Array.isArray(v) ? v.join(",") : String(v))
  }
  const s = sp.toString()
  return s ? `?${s}` : ""
}

async function request<T>(method: string, path: string, body?: unknown, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" }
  if (method !== "GET") headers["X-Requested-With"] = "palate"
  let payload: BodyInit | undefined
  if (body instanceof FormData) payload = body
  else if (body !== undefined) {
    headers["Content-Type"] = "application/json"
    payload = JSON.stringify(body)
  }

  const done = slowRequests.track()
  let res: Response
  try {
    res = await fetch(`/api${path}`, { method, headers, body: payload, credentials: "include", ...init })
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e
    setUnreachable(true)
    throw new ApiError(0, "You seem to be offline. We'll keep trying.")
  } finally {
    done()
  }

  setUnreachable(false)
  if (res.status === 204 || res.status === 202) return undefined as T
  const text = await res.text()
  const data = text ? safeJson(text) : null
  if (!res.ok) {
    const serverTitle = data && typeof data === "object" && "title" in data && typeof data.title === "string" ? data.title : null
    const title: string =
      serverTitle ||
      (res.status === 429 ? "That's a lot of requests — give it a moment." : res.status >= 500 ? "The kitchen's having trouble. Please try again." : "Something went wrong.")
    const errors = data && typeof data === "object" && "errors" in data ? (data.errors as Record<string, string[]>) : null
    throw new ApiError(res.status, errors ? Object.values(errors)[0]?.[0] ?? title : title, errors)
  }
  return data as T
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

export const api = {
  get: <T>(path: string, params?: Query, init?: RequestInit) => request<T>("GET", path + (params ? qs(params) : ""), undefined, init),
  post: <T>(path: string, body?: unknown) => request<T>("POST", path, body ?? {}),
  put: <T>(path: string, body?: unknown) => request<T>("PUT", path, body ?? {}),
  patch: <T>(path: string, body?: unknown) => request<T>("PATCH", path, body ?? {}),
  del: <T>(path: string, body?: unknown) => request<T>("DELETE", path, body),
}
