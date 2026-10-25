import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"
import { Home, LocateFixed, MapPin, Search } from "lucide-react"
import { toast } from "sonner"
import { Panel } from "@/components/Panel"
import { Dots } from "@/components/bits"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useDebounced } from "@/lib/hooks"
import { location, useLocationState } from "@/lib/location"
import { useMe, useSavePreferences } from "@/lib/queries"
import type { Area, Metro, Place } from "@/lib/types"
import { cn } from "@/lib/utils"

const Ctx = createContext<{ open: () => void }>({ open: () => {} })
export const useLocationPicker = () => useContext(Ctx)

export function LocationProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const show = useCallback(() => setOpen(true), [])
  const value = useMemo(() => ({ open: show }), [show])
  return (
    <Ctx.Provider value={value}>
      {children}
      <LocationSheet open={open} onOpenChange={setOpen} />
    </Ctx.Provider>
  )
}

export function useAreas() {
  return useQuery({ queryKey: ["areas"], queryFn: () => api.get<Area[]>("/areas"), staleTime: Infinity })
}

export function useMetros() {
  return useQuery({ queryKey: ["metros"], queryFn: () => api.get<Metro[]>("/metros"), staleTime: Infinity })
}

/** The covered city closest to a point (by rough distance, which is all a picker needs). */
export function nearestMetro(metros: Metro[] | undefined, lat: number, lng: number) {
  let best: Metro | undefined
  let bestD = Infinity
  for (const m of metros ?? []) {
    const d = (m.lat - lat) ** 2 + ((m.lng - lng) * Math.cos((lat * Math.PI) / 180)) ** 2
    if (d < bestD) {
      best = m
      bestD = d
    }
  }
  return best
}

/** Explains location use, then asks the browser exactly once per tap. */
export function UseMyLocation({ onDone, className }: { onDone?: () => void; className?: string }) {
  const loc = useLocationState()
  return (
    <div className={className}>
      <Button
        variant="ink"
        size="lg"
        className="w-full"
        disabled={loc.status === "locating"}
        onClick={async () => {
          const ok = await location.requestDevice()
          if (ok) onDone?.()
        }}
      >
        {loc.status === "locating" ? <Dots /> : <LocateFixed />}
        {loc.status === "locating" ? "Finding you" : "Use my current location"}
      </Button>
      {loc.status === "denied" && (
        <p className="mt-2 text-[13px] text-warn" role="status">
          Location is blocked for this site. You can allow it in your browser settings, or choose a place below.
        </p>
      )}
      {loc.status === "unavailable" && (
        <p className="mt-2 text-[13px] text-warn" role="status">
          We couldn't get a location from this device. Choose a neighbourhood or search below.
        </p>
      )}
    </div>
  )
}

function LocationSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { data: me } = useMe()
  const savePrefs = useSavePreferences()
  const { data: areas } = useAreas()
  const { data: metros } = useMetros()
  const loc = useLocationState()
  // Which city's neighbourhoods are showing: the one you're in, until you tap another.
  const [city, setCity] = useState<string | null>(null)
  const shown = city ?? nearestMetro(metros, loc.lat, loc.lng)?.id ?? "toronto"
  const shownMetro = metros?.find((m) => m.id === shown)
  const [q, setQ] = useState("")
  const dq = useDebounced(q.trim(), 350)
  const results = useQuery({
    queryKey: ["geocode", dq],
    queryFn: () => api.get<Place[]>("/geocode", { q: dq }),
    enabled: dq.length >= 2,
    staleTime: 10 * 60_000,
  })
  const [makeHome, setMakeHome] = useState(false)

  useEffect(() => {
    if (open) {
      setQ("")
      setMakeHome(false)
      setCity(null)
    }
  }, [open])

  const choose = (p: Place) => {
    location.setPlace(p)
    if (makeHome && me) {
      savePrefs.mutate({ ...me.preferences, homeLabel: p.detail ? `${p.label}, ${p.detail}` : p.label, homeLat: p.lat, homeLng: p.lng })
      toast("Saved as your home area")
    }
    onOpenChange(false)
  }

  const home = me?.preferences.homeLat != null && me.preferences.homeLng != null ? me.preferences : null

  return (
    <Panel
      open={open}
      onOpenChange={onOpenChange}
      eyebrow="Discovering around"
      title={loc.label}
      description="Recommendations are ranked by distance from here. Your device location is read once when you ask, rounded, and never stored or tracked."
    >
      <UseMyLocation onDone={() => onOpenChange(false)} className="mb-6" />

      {home && (
        <button
          type="button"
          onClick={() => choose({ label: home.homeLabel?.split(",")[0] ?? "Home", detail: "Home", lat: home.homeLat!, lng: home.homeLng! })}
          className="mb-6 flex w-full items-center gap-3 rounded-lg border border-rule bg-ivory px-4 py-3 text-left hover:border-rule-strong"
        >
          <Home className="size-4 text-gold" />
          <span className="min-w-0 flex-1">
            <span className="block font-medium">Home</span>
            <span className="block truncate text-[12.5px] text-ink-3">{home.homeLabel}</span>
          </span>
        </button>
      )}

      <div className="label-mono mb-2">Search a place</div>
      <div className="flex items-center gap-2 rounded-lg border border-rule-strong bg-ivory px-3 focus-within:border-terracotta">
        <Search className="size-4 text-ink-3" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Neighbourhood, postal code or city"
          className="h-11 min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-ink-3"
          aria-label="Search for a place"
        />
      </div>
      {me && !me.isGuest && (
        <label className="mt-2.5 flex items-center gap-2 text-[13px] text-ink-2">
          <input type="checkbox" checked={makeHome} onChange={(e) => setMakeHome(e.target.checked)} className="size-4 accent-[var(--terracotta)]" />
          Also save as my home area
        </label>
      )}
      <div className="mt-2 min-h-[48px]">
        {results.isFetching && <div className="py-3 text-[13px] text-ink-3">Searching…</div>}
        {results.data?.length === 0 && !results.isFetching && <div className="py-3 text-[13px] text-ink-3">No places found. Try a postal code like “M5T” or a city name.</div>}
        {results.isError && <div className="py-3 text-[13px] text-warn">Place search is unavailable right now. Pick a neighbourhood below.</div>}
        {results.data?.map((p) => (
          <button key={`${p.lat},${p.lng}`} type="button" onClick={() => choose(p)} className="flex w-full items-center gap-3 border-b border-rule py-3 text-left last:border-b-0 hover:text-terracotta-deep">
            <MapPin className="size-4 shrink-0 text-ink-3" />
            <span className="min-w-0">
              <span className="block truncate font-medium">{p.label}</span>
              {p.detail && <span className="block truncate text-[12.5px] text-ink-3">{p.detail}</span>}
            </span>
          </button>
        ))}
      </div>

      {metros && metros.length > 1 && (
        <>
          <div className="label-mono mt-6 mb-3">Cities</div>
          <div className="scroll-x -mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="group" aria-label="Cities">
            {metros.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={m.id === shown}
                onClick={() => setCity(m.id)}
                className={cn(
                  "h-9 shrink-0 rounded-full border px-3.5 text-[13.5px] transition-colors",
                  m.id === shown ? "border-ink bg-ink text-paper" : "border-rule-strong text-ink-2 hover:border-ink/40 hover:text-ink",
                )}
              >
                {m.name}
              </button>
            ))}
          </div>
        </>
      )}

      <div className="label-mono mt-6 mb-3">{shownMetro?.name ?? "Toronto"} neighbourhoods</div>
      <div className="flex flex-wrap gap-2">
        {areas
          ?.filter((a) => (a.metro ?? "toronto") === shown)
          .map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => choose({ label: a.name === "Downtown" && a.city !== "Toronto" ? `Downtown ${a.city}` : a.name, detail: a.city, lat: a.lat, lng: a.lng })}
              className={cn(
                "h-9 rounded-full border px-3.5 text-[13.5px] transition-colors",
                Math.abs(loc.lat - a.lat) < 1e-3 && Math.abs(loc.lng - a.lng) < 1e-3 ? "border-ink bg-ink text-paper" : "border-rule-strong text-ink-2 hover:border-ink/40 hover:text-ink",
              )}
            >
              {a.name}
            </button>
          ))}
      </div>
      <p className="mt-6 text-[12px] text-ink-3">
        Place search by{" "}
        <a className="link-ink" href="https://nominatim.org" target="_blank" rel="noreferrer">
          Nominatim
        </a>{" "}
        · © OpenStreetMap contributors
      </p>
    </Panel>
  )
}
