import { useSyncExternalStore } from "react"
import { api, ApiError } from "./api"
import type { CreateVisitInput, VisitMutationResult } from "./types"

/**
 * Stamps recorded without a connection wait here and are replayed when the browser is back
 * online. Every visit carries a client-generated id and the server treats a repeated id as the
 * same visit, so a replay can never create a duplicate. Entries are dropped only once the
 * server has confirmed them, or rejected them for a reason a retry can't fix.
 */
const KEY = "pp.outbox.v1"

export interface OutboxItem {
  userId: string
  input: CreateVisitInput
  queuedAt: string
  error?: string
}

let items: OutboxItem[] = read()
const listeners = new Set<() => void>()
let flushing: Promise<void> | null = null

function read(): OutboxItem[] {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as OutboxItem[]) : []
  } catch {
    return []
  }
}

function write(next: OutboxItem[]) {
  items = next
  try {
    localStorage.setItem(KEY, JSON.stringify(items))
  } catch {
    /* if storage is full the item still lives in memory for this session */
  }
  for (const l of listeners) l()
}

export const outbox = {
  all: () => items,
  forUser: (userId: string) => items.filter((i) => i.userId === userId),
  add(userId: string, input: CreateVisitInput) {
    if (items.some((i) => i.input.id === input.id)) return
    write([...items, { userId, input, queuedAt: new Date().toISOString() }])
  },
  remove(id: string) {
    write(items.filter((i) => i.input.id !== id))
  },
  /** Sends queued visits for the signed-in user. Resolves with the confirmed results. */
  flush(userId: string, onDone?: (r: VisitMutationResult) => void): Promise<void> {
    if (flushing) return flushing
    flushing = (async () => {
      for (const item of items.filter((i) => i.userId === userId)) {
        try {
          const r = await api.post<VisitMutationResult>("/visits", item.input)
          outbox.remove(item.input.id)
          onDone?.(r)
        } catch (e) {
          const err = e as ApiError
          if (err.isNetwork || err.status >= 500 || err.status === 429) break // try again later
          // Validation or permission problems won't fix themselves: keep the entry visible with its reason.
          write(items.map((i) => (i.input.id === item.input.id ? { ...i, error: err.message } : i)))
        }
      }
    })().finally(() => {
      flushing = null
    })
    return flushing
  },
}

export function useOutbox(userId: string | undefined) {
  const all = useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => items,
  )
  return userId ? all.filter((i) => i.userId === userId) : []
}
