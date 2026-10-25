import { keepPreviousData, QueryClient, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { api, ApiError } from "./api"
import { localTime, useLocationState } from "./location"
import { outbox } from "./outbox"
import type {
  AuthConfig, Catalog, CreateVisitInput, DiscoverResult, Home, JournalPage, Me, Passport, PassportEntry, Preferences,
  RestaurantCard, RestaurantDetail, Review, ReviewInput, Visit, VisitMutationResult,
} from "./types"

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 20_000,
      refetchOnWindowFocus: true,
      // A sleeping server can take up to a minute to wake: keep trying through 5xx and network
      // errors for about that long, but never retry a request the server actually refused.
      retry: (count, err) => {
        const e = err as ApiError
        if (e.status >= 400 && e.status < 500) return false
        return count < 7
      },
      retryDelay: (n) => Math.min(1500 * 2 ** n, 10_000),
    },
  },
})

/** Tells other open tabs to refresh after a change (other devices pick it up on focus/poll). */
const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("pp-sync") : null
channel?.addEventListener("message", () => {
  void queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "catalog" })
})
export function announceChange() {
  channel?.postMessage("changed")
}

export const keys = {
  me: ["me"] as const,
  authConfig: ["auth-config"] as const,
  catalog: ["catalog"] as const,
  passport: ["passport"] as const,
  journal: (f: object) => ["journal", f] as const,
  home: (lat: number, lng: number, r: number) => ["home", lat, lng, r] as const,
  discover: (f: object) => ["discover", f] as const,
  restaurant: (id: string) => ["restaurant", id] as const,
  saved: ["saved"] as const,
  visit: (id: string) => ["visit", id] as const,
}

const LIVE = { refetchInterval: 30_000 } // while the tab is visible; picks up other devices' changes

// ── Session ─────────────────────────────────────────────────────────────────

export function useMe() {
  return useQuery({
    queryKey: keys.me,
    queryFn: async () => {
      try {
        const me = await api.get<Me>("/me")
        setHint(true)
        return me
      } catch (e) {
        if ((e as ApiError).status === 401) {
          setHint(false)
          return null
        }
        throw e
      }
    },
    staleTime: 60_000,
    ...LIVE,
  })
}

export function useAuthConfig() {
  return useQuery({ queryKey: keys.authConfig, queryFn: () => api.get<AuthConfig>("/auth/config"), staleTime: Infinity })
}

export function useCatalog() {
  return useQuery({
    queryKey: keys.catalog,
    queryFn: () => api.get<Catalog>("/catalog"),
    staleTime: 60 * 60_000,
    select: (c) => ({
      ...c,
      bySlug: new Map(c.traditions.map((t) => [t.slug, t])),
      regionById: new Map(c.regions.map((r) => [r.id, r])),
    }),
  })
}

export function usePassport(enabled = true) {
  return useQuery({ queryKey: keys.passport, queryFn: () => api.get<Passport>("/passport"), enabled, ...LIVE })
}

// ── Discovery ───────────────────────────────────────────────────────────────

export interface DiscoverFilters {
  tradition?: string
  region?: string
  country?: string
  maxPrice?: number
  diet?: string[]
  openNow?: boolean
  q?: string
  sort?: "recommended" | "distance" | "name"
  unstampedOnly?: boolean
  savedOnly?: boolean
  curatedOnly?: boolean
  radiusKm: number
}

export function useDiscover(filters: DiscoverFilters, pageSize = 20) {
  const loc = useLocationState()
  const f = { ...filters, lat: loc.lat, lng: loc.lng, pageSize }
  return useInfiniteQuery({
    queryKey: keys.discover(f),
    queryFn: ({ pageParam, signal }) =>
      api.get<DiscoverResult>("/discover", { ...f, diet: filters.diet, page: pageParam, localTime: localTime() }, { signal }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page * last.pageSize < last.total ? last.page + 1 : undefined),
    placeholderData: keepPreviousData,
    // While OpenStreetMap results are still arriving for this area, check back.
    refetchInterval: (q) => (q.state.data?.pages[0]?.coverage.status === "updating" ? 5000 : false),
  })
}

export function useHome(radiusKm: number) {
  const loc = useLocationState()
  return useQuery({
    queryKey: keys.home(loc.lat, loc.lng, radiusKm),
    queryFn: () => api.get<Home>("/home", { lat: loc.lat, lng: loc.lng, radiusKm, localTime: localTime() }),
    placeholderData: keepPreviousData,
    refetchInterval: (q) => (q.state.data?.coverage.status === "updating" ? 6000 : 60_000),
  })
}

export function useRestaurant(id: string | undefined) {
  const loc = useLocationState()
  return useQuery({
    queryKey: keys.restaurant(id ?? ""),
    queryFn: () => api.get<RestaurantDetail>(`/restaurants/${id}`, { lat: loc.lat, lng: loc.lng, localTime: localTime() }),
    enabled: !!id,
  })
}

export function useSaved() {
  const loc = useLocationState()
  return useQuery({ queryKey: keys.saved, queryFn: () => api.get<RestaurantCard[]>("/saved", { lat: loc.lat, lng: loc.lng }), ...LIVE })
}

export function useToggleSave() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, saved }: { id: string; saved: boolean }) => (saved ? api.put(`/saved/${id}`) : api.del(`/saved/${id}`)),
    onMutate: async ({ id, saved }) => {
      // Optimistically flip the flag wherever this restaurant appears.
      qc.setQueriesData<RestaurantDetail>({ queryKey: ["restaurant", id] }, (d) => (d ? { ...d, card: { ...d.card, saved } } : d))
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: keys.saved })
      void qc.invalidateQueries({ queryKey: ["discover"] })
      void qc.invalidateQueries({ queryKey: ["home"] })
      void qc.invalidateQueries({ queryKey: ["restaurant"] })
      announceChange()
    },
  })
}

// ── Journal & stamps ────────────────────────────────────────────────────────

export interface JournalFilters {
  tradition?: string
  minRating?: number
  q?: string
  from?: string
  to?: string
  visibility?: string
}

export function useJournal(filters: JournalFilters) {
  return useInfiniteQuery({
    queryKey: keys.journal(filters),
    queryFn: ({ pageParam }) => api.get<JournalPage>("/visits", { ...filters, page: pageParam, pageSize: 20 }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page * last.pageSize < last.total ? last.page + 1 : undefined),
    placeholderData: keepPreviousData,
    ...LIVE,
  })
}

export function useVisit(id: string | undefined) {
  return useQuery({ queryKey: keys.visit(id ?? ""), queryFn: () => api.get<Visit>(`/visits/${id}`), enabled: !!id })
}

function invalidateJournal() {
  void queryClient.invalidateQueries({ queryKey: keys.passport })
  void queryClient.invalidateQueries({ queryKey: ["journal"] })
  void queryClient.invalidateQueries({ queryKey: ["home"] })
  void queryClient.invalidateQueries({ queryKey: ["discover"] })
  void queryClient.invalidateQueries({ queryKey: ["restaurant"] })
  void queryClient.invalidateQueries({ queryKey: ["visit"] })
  announceChange()
}

function applyEntry(entry: PassportEntry) {
  queryClient.setQueryData<Passport>(keys.passport, (p) => {
    if (!p) return p
    const exists = p.entries.some((e) => e.slug === entry.slug)
    const entries = exists ? p.entries.map((e) => (e.slug === entry.slug ? entry : e)) : [...p.entries, entry]
    return { ...p, entries, stamped: entries.length }
  })
}

export type StampOutcome =
  | { kind: "saved"; result: VisitMutationResult }
  | { kind: "queued"; entry: PassportEntry }

/**
 * Records a visit. The passport updates the moment the request succeeds; if the network is
 * down the visit is queued on this device and the stamp shows as pending until it syncs.
 */
export function useCreateVisit(userId: string | undefined) {
  return useMutation({
    mutationFn: async (input: CreateVisitInput): Promise<StampOutcome> => {
      try {
        const result = await api.post<VisitMutationResult>("/visits", input)
        return { kind: "saved", result }
      } catch (e) {
        const err = e as ApiError
        if ((err.isNetwork || err.status >= 500) && userId) {
          outbox.add(userId, input)
          const existing = queryClient.getQueryData<Passport>(keys.passport)?.entries.find((x) => x.slug === input.traditionSlug)
          const entry: PassportEntry = existing ?? {
            slug: input.traditionSlug,
            firstExperiencedOn: input.visitedOn,
            stampedAt: new Date().toISOString(),
            rotation: -6,
            visitCount: 1,
          }
          return { kind: "queued", entry }
        }
        throw e
      }
    },
    onSuccess: (r) => {
      if (r.kind === "saved") {
        if (r.result.entry) applyEntry(r.result.entry)
        invalidateJournal()
      } else applyEntry(r.entry)
    },
  })
}

export function useDeleteVisit() {
  return useMutation({
    mutationFn: (id: string) => {
      outbox.remove(id)
      return api.del<{ traditionSlug: string; stampRemoved: boolean }>(`/visits/${id}`)
    },
    onSuccess: (r) => {
      if (r.stampRemoved)
        queryClient.setQueryData<Passport>(keys.passport, (p) =>
          p ? { ...p, entries: p.entries.filter((e) => e.slug !== r.traditionSlug), stamped: p.stamped - 1 } : p,
        )
      invalidateJournal()
    },
    onError: (e) => {
      if ((e as ApiError).status === 404) invalidateJournal()
    },
  })
}

export function useUpdateVisit() {
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; restaurantId: string | null; placeName: string | null; traditionSlug: string; visitedOn: string; dishes: string[]; version: number }) =>
      api.put<VisitMutationResult>(`/visits/${id}`, body),
    onSuccess: invalidateJournal,
    onError: (e) => {
      if ((e as ApiError).status === 409) invalidateJournal()
    },
  })
}

export function useSaveReview() {
  return useMutation({
    mutationFn: ({ visitId, review }: { visitId: string; review: ReviewInput }) => api.put<Review>(`/visits/${visitId}/review`, review),
    onSuccess: invalidateJournal,
    onError: (e) => {
      if ((e as ApiError).status === 409) invalidateJournal()
    },
  })
}

export function useDeleteReview() {
  return useMutation({ mutationFn: (visitId: string) => api.del(`/visits/${visitId}/review`), onSuccess: invalidateJournal })
}

export function useRemoveStamp() {
  return useMutation({ mutationFn: (slug: string) => api.del(`/passport/${slug}`), onSuccess: invalidateJournal })
}

export function useUploadPhoto() {
  return useMutation({
    mutationFn: async ({ visitId, file }: { visitId: string; file: File }) => {
      const { blob, width, height } = await resizeImage(file)
      const form = new FormData()
      form.append("file", blob, "photo.jpg")
      form.append("width", String(width))
      form.append("height", String(height))
      return api.post(`/visits/${visitId}/photos`, form)
    },
    onSuccess: invalidateJournal,
  })
}

export function useDeletePhoto() {
  return useMutation({ mutationFn: (id: string) => api.del(`/photos/${id}`), onSuccess: invalidateJournal })
}

/** Downscales to 1600px on the long edge as JPEG, keeping uploads small on mobile data. */
async function resizeImage(file: File): Promise<{ blob: Blob; width: number; height: number }> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height))
  const width = Math.round(bitmap.width * scale)
  const height = Math.round(bitmap.height * scale)
  const canvas = document.createElement("canvas")
  canvas.width = width
  canvas.height = height
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't read that image."))), "image/jpeg", 0.84),
  )
  return { blob, width, height }
}

// ── Account ─────────────────────────────────────────────────────────────────

export function useSavePreferences() {
  return useMutation({
    mutationFn: (p: Preferences) => api.put<Preferences>("/me/preferences", p),
    onSuccess: (p) => {
      queryClient.setQueryData<Me | null>(keys.me, (m) => (m ? { ...m, preferences: p } : m))
      void queryClient.invalidateQueries({ queryKey: ["home"] })
      void queryClient.invalidateQueries({ queryKey: ["discover"] })
      announceChange()
    },
  })
}

const HINT = "pp.session"
/** Whether this browser had a session last time — lets the app shell render before the server answers. */
export function hadSession() {
  try {
    return localStorage.getItem(HINT) === "1"
  } catch {
    return false
  }
}
function setHint(on: boolean) {
  try {
    if (on) localStorage.setItem(HINT, "1")
    else localStorage.removeItem(HINT)
  } catch {
    /* ignore */
  }
}

export function signedIn(me: Me) {
  setHint(true)
  queryClient.setQueryData(keys.me, me)
  void queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "catalog" && q.queryKey[0] !== "auth-config" })
  announceChange()
}

export function signedOut() {
  setHint(false)
  queryClient.setQueryData(keys.me, null)
  queryClient.removeQueries({ predicate: (q) => !["catalog", "auth-config", "me"].includes(q.queryKey[0] as string) })
  announceChange()
}
