import { lazy, useMemo, useState } from "react"
import { Link, useSearchParams } from "react-router"
import { AnimatePresence, motion } from "motion/react"
import { List, Map as MapIcon, Search, SlidersHorizontal, X } from "lucide-react"
import { EmptyState, ErrorState, OsmCredit, Shimmer } from "@/components/bits"
import { LazyMap as MapView } from "@/components/LazyMap"
import { Panel } from "@/components/Panel"
import { RestaurantRow, SaveButton } from "@/components/restaurant/cards"
import { Stamp, regionInk } from "@/components/stamp/Stamp"
import { Button } from "@/components/ui/button"
import { Slider } from "@/components/ui/slider"
import { distance } from "@/lib/format"
import { useDebounced, useIsDesktop, useStuck } from "@/lib/hooks"
import { useLocationState } from "@/lib/location"
import { useCatalog, useDiscover, useMe, type DiscoverFilters } from "@/lib/queries"
import { cn } from "@/lib/utils"

export const DIETS = [
  ["halal", "Halal"],
  ["vegetarian", "Vegetarian"],
  ["vegan", "Vegan"],
  ["gluten-free", "Gluten-free"],
] as const

export type SetFilters = (patch: Record<string, string | number | boolean | undefined | null>) => void

export function useFilters() {
  const [params, setParams] = useSearchParams()
  const { data: me } = useMe()
  const f: DiscoverFilters = {
    tradition: params.get("cuisine") ?? undefined,
    region: params.get("region") ?? undefined,
    country: params.get("country") ?? undefined,
    maxPrice: params.get("price") ? Number(params.get("price")) : undefined,
    diet: params.get("diet")?.split(",").filter(Boolean) ?? [],
    openNow: params.get("open") === "1",
    unstampedOnly: params.get("new") === "1",
    curatedOnly: params.get("picks") === "1",
    savedOnly: params.get("saved") === "1",
    sort: (params.get("sort") as DiscoverFilters["sort"]) ?? "recommended",
    q: params.get("q") ?? undefined,
    radiusKm: params.get("km") ? Number(params.get("km")) : (me?.preferences.radiusKm ?? 5),
  }
  const set = (patch: Record<string, string | number | boolean | undefined | null>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined || v === null || v === "" || v === false) next.delete(k)
      else next.set(k, v === true ? "1" : String(v))
    }
    setParams(next, { replace: true })
  }
  return { f, set, params }
}

const MobileExplore = lazy(() => import("@/mobile/MobileExplore").then((m) => ({ default: m.MobileExplore })))

export function ExplorePage() {
  return useIsDesktop() ? <DesktopExplore /> : <MobileExplore />
}

function DesktopExplore() {
  const { f, set } = useFilters()
  const desktop = useIsDesktop()
  const loc = useLocationState()
  const [bar, stuck] = useStuck<HTMLDivElement>()
  const { data: cat } = useCatalog()
  const [q, setQ] = useState(f.q ?? "")
  const dq = useDebounced(q, 350)
  const filters = useMemo(() => ({ ...f, q: dq.trim() || undefined }), [f, dq])
  const discover = useDiscover(filters, 20)
  const [view, setView] = useState<"list" | "map">("list")
  const [active, setActive] = useState<string | null>(null)
  const [panel, setPanel] = useState(false)

  const items = useMemo(() => discover.data?.pages.flatMap((p) => p.items) ?? [], [discover.data])
  const first = discover.data?.pages[0]
  const activeCard = items.find((i) => i.id === active)
  const activeTradition = f.tradition ? cat?.bySlug.get(f.tradition) : undefined
  const advancedCount = [f.tradition, f.region, f.country, f.maxPrice, f.diet?.length ? 1 : undefined, f.radiusKm !== 5 ? 1 : undefined].filter(Boolean).length

  const toggles: { key: string; label: string; on: boolean }[] = [
    { key: "open", label: "Open now", on: !!f.openNow },
    { key: "new", label: "New stamps only", on: !!f.unstampedOnly },
    { key: "picks", label: "Editor's picks", on: !!f.curatedOnly },
    { key: "saved", label: "Saved", on: !!f.savedOnly },
  ]

  const list = (
    <div>
      {discover.isLoading && !first ? (
        <div className="space-y-4 py-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="flex gap-4">
              <Shimmer className="size-[58px] rounded-full" />
              <div className="flex-1 space-y-2">
                <Shimmer className="h-5 w-2/3" />
                <Shimmer className="h-4 w-1/3" />
                <Shimmer className="h-6 w-1/2" />
              </div>
            </div>
          ))}
        </div>
      ) : discover.isError && !first ? (
        <ErrorState message={(discover.error as Error).message} onRetry={() => discover.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState
          art={activeTradition ? <Stamp word={activeTradition.stampWord} motif={activeTradition.motif} region={activeTradition.region} variant="blank" size={96} /> : undefined}
          title={activeTradition ? `No ${activeTradition.name} places within ${f.radiusKm} km` : "Nothing matches those filters"}
          body={
            f.openNow && first?.hiddenUnknownHours
              ? `${first.hiddenUnknownHours} places nearby don't list their hours, so "Open now" hides them.`
              : "Try widening the distance, clearing a filter, or exploring another neighbourhood."
          }
          action={
            <div className="flex flex-wrap justify-center gap-2">
              {f.radiusKm < 25 && (
                <Button variant="outline" onClick={() => set({ km: Math.min(25, f.radiusKm * 2) })}>
                  Search {Math.min(25, f.radiusKm * 2)} km
                </Button>
              )}
              <Button variant="ghost" onClick={() => set({ cuisine: null, region: null, country: null, price: null, diet: null, open: null, new: null, picks: null, saved: null })}>
                Clear filters
              </Button>
            </div>
          }
        />
      ) : (
        <>
          <ul aria-label="Restaurants">
            {items.map((c) => (
              <li key={c.id}>
                <RestaurantRow card={c} onHover={desktop ? setActive : undefined} active={active === c.id} />
              </li>
            ))}
          </ul>
          {discover.hasNextPage && (
            <div className="py-6 text-center">
              <Button variant="outline" onClick={() => discover.fetchNextPage()} disabled={discover.isFetchingNextPage}>
                {discover.isFetchingNextPage ? "Loading…" : "Show more places"}
              </Button>
            </div>
          )}
          {f.openNow && !!first?.hiddenUnknownHours && (
            <p className="pb-4 text-center text-[12.5px] text-ink-3">{first.hiddenUnknownHours} nearby places without listed hours are hidden by “Open now”.</p>
          )}
        </>
      )}
    </div>
  )

  return (
    <div className="lg:grid lg:min-h-dvh lg:grid-cols-[minmax(0,560px)_minmax(0,1fr)]">
      <div className="min-w-0 px-4 pt-6 sm:px-6 lg:px-8 lg:pt-10">
        <h1 className="display-lg">Explore</h1>
        <p className="mt-1 text-[14px] text-ink-2">
          {activeTradition ? `${activeTradition.name} around ${loc.label}` : `The world's kitchens around ${loc.label}`}
        </p>

        <div ref={bar} data-stuck={stuck} className="sticky-bar sticky top-14 z-20 -mx-4 mt-5 px-4 pt-1 pb-3 sm:-mx-6 sm:px-6 lg:top-0 lg:-mx-8 lg:px-8 lg:pt-3">
          <div className="flex gap-2">
            <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-full border border-rule-strong bg-ivory px-4 focus-within:border-terracotta">
              <Search className="size-4 shrink-0 text-ink-3" />
              <input
                value={q}
                onChange={(e) => {
                  setQ(e.target.value)
                  set({ q: e.target.value || null })
                }}
                placeholder="Restaurant or cuisine"
                className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-ink-3"
                aria-label="Search restaurants or cuisines"
              />
              {q && (
                <button type="button" onClick={() => { setQ(""); set({ q: null }) }} aria-label="Clear search" className="text-ink-3 hover:text-ink">
                  <X className="size-4" />
                </button>
              )}
            </label>
            <Button variant="outline" className="h-11 shrink-0" onClick={() => setPanel(true)} aria-label="Filters">
              <SlidersHorizontal />
              <span className="hidden sm:inline">Filters</span>
              {advancedCount > 0 && <span className="grid size-5 place-items-center rounded-full bg-terracotta text-[11px] text-primary-foreground">{advancedCount}</span>}
            </Button>
            {!desktop && (
              <Button variant="outline" className="h-11 shrink-0" onClick={() => setView(view === "list" ? "map" : "list")} aria-label={view === "list" ? "Show map" : "Show list"}>
                {view === "list" ? <MapIcon /> : <List />}
              </Button>
            )}
          </div>
          <div className="scroll-x -mx-4 mt-2.5 flex gap-2 overflow-x-auto px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:flex-wrap lg:px-0">
            {activeTradition && (
              <button type="button" onClick={() => set({ cuisine: null })} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium text-ivory" style={{ background: regionInk(activeTradition.region) }}>
                {activeTradition.name} <X className="size-3.5" />
              </button>
            )}
            {toggles.map((t) => (
              <button
                key={t.key}
                type="button"
                aria-pressed={t.on}
                onClick={() => set({ [t.key]: !t.on })}
                className={cn("h-8 shrink-0 rounded-full border px-3 text-[13px] transition-colors", t.on ? "border-ink bg-ink text-paper" : "border-rule-strong text-ink-2 hover:text-ink")}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="mt-2.5 flex items-center justify-between text-[12.5px] text-ink-3">
            <span aria-live="polite">
              {first ? `${first.total} place${first.total === 1 ? "" : "s"} within ${f.radiusKm} km` : " "}
              {first?.coverage.status === "updating" && " · gathering more…"}
            </span>
            <select
              value={f.sort}
              onChange={(e) => set({ sort: e.target.value === "recommended" ? null : e.target.value })}
              className="bg-transparent text-[12.5px] text-ink-2 outline-none"
              aria-label="Sort"
            >
              <option value="recommended">Recommended</option>
              <option value="distance">Nearest</option>
              <option value="name">A–Z</option>
            </select>
          </div>
        </div>

        {(desktop || view === "list") && list}
        {(desktop || view === "list") && <OsmCredit className="py-8" />}
      </div>

      {(desktop || view === "map") && (
        <div className={cn(desktop ? "sticky top-0 h-dvh border-l border-rule" : "fixed inset-x-0 top-[calc(56px+env(safe-area-inset-top))] bottom-[calc(64px+env(safe-area-inset-bottom))] z-10")}>
          <MapView items={items} center={loc} activeId={active} onSelect={setActive} className="size-full" />
          <AnimatePresence>
            {activeCard && (desktop ? false : true) && (
              <motion.div initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 30, opacity: 0 }} className="absolute inset-x-3 bottom-3">
                <div className="surface relative flex items-center gap-3 p-3 shadow-[0_14px_40px_-18px_rgb(var(--shadow-ink)/0.6)]">
                  <Link to={`/r/${activeCard.id}`} className="min-w-0 flex-1">
                    <div className="truncate font-display text-[17px]">{activeCard.name}</div>
                    <div className="truncate text-[13px] text-ink-2">{[activeCard.cuisines[0]?.name, distance(activeCard.distanceKm), activeCard.neighbourhood].filter(Boolean).join(" · ")}</div>
                  </Link>
                  <SaveButton card={activeCard} />
                  <button type="button" onClick={() => setActive(null)} aria-label="Close" className="grid size-9 place-items-center text-ink-3">
                    <X className="size-4" />
                  </button>
                </div>
              </motion.div>
            )}
            {activeCard && desktop && (
              <motion.div initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 20, opacity: 0 }} className="absolute bottom-6 left-6 w-[360px]">
                <div className="surface relative p-4 shadow-[0_14px_40px_-18px_rgb(var(--shadow-ink)/0.6)]">
                  <Link to={`/r/${activeCard.id}`} className="block">
                    <div className="font-display text-[19px] hover:text-terracotta-deep">{activeCard.name}</div>
                    <div className="mt-0.5 text-[13px] text-ink-2">{[activeCard.cuisines[0]?.name, distance(activeCard.distanceKm), activeCard.neighbourhood].filter(Boolean).join(" · ")}</div>
                    {activeCard.reasons[0] && <div className="mt-2 text-[12.5px] text-ink-3 italic">{activeCard.reasons[0]}</div>}
                  </Link>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      <FilterPanel open={panel} onOpenChange={setPanel} f={f} set={set} />
    </div>
  )
}

function FilterPanel({ open, onOpenChange, f, set }: { open: boolean; onOpenChange: (o: boolean) => void; f: DiscoverFilters; set: (p: Record<string, string | number | boolean | undefined | null>) => void }) {
  const { data: cat } = useCatalog()
  const [cq, setCq] = useState("")
  const [km, setKm] = useState(f.radiusKm)
  const regionTraditions = cat?.traditions.filter((t) => (!f.region || t.region === f.region) && (!cq || t.name.toLowerCase().includes(cq.toLowerCase()))) ?? []
  const countries = useMemo(() => {
    const m = new Map<string, string>()
    for (const t of cat?.traditions ?? []) for (const c of t.countries) m.set(c.code, c.name)
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]))
  }, [cat])

  return (
    <Panel
      open={open}
      onOpenChange={onOpenChange}
      title="Filters"
      footer={
        <div className="flex gap-2.5">
          <Button variant="ghost" size="lg" onClick={() => set({ cuisine: null, region: null, country: null, price: null, diet: null, km: null })}>
            Reset
          </Button>
          <Button size="lg" className="flex-1" onClick={() => onOpenChange(false)}>
            Show places
          </Button>
        </div>
      }
    >
      <section className="mb-7">
        <div className="mb-3 flex items-baseline justify-between">
          <span className="label-mono">Distance</span>
          <span className="text-[14px] font-medium tabular">{km} km</span>
        </div>
        <Slider value={[km]} min={1} max={25} step={1} onValueChange={(v) => setKm(v[0])} onValueCommit={(v) => set({ km: v[0] })} aria-label="Search radius in kilometres" />
      </section>

      <section className="mb-7">
        <div className="label-mono mb-3">Region</div>
        <div className="flex flex-wrap gap-2">
          <Pill on={!f.region} onClick={() => set({ region: null })}>
            Everywhere
          </Pill>
          {cat?.regions.map((r) => (
            <Pill key={r.id} on={f.region === r.id} onClick={() => set({ region: f.region === r.id ? null : r.id, cuisine: null })} ink={regionInk(r.id)}>
              {r.name}
            </Pill>
          ))}
        </div>
      </section>

      <section className="mb-7">
        <div className="label-mono mb-3">Cuisine</div>
        <input value={cq} onChange={(e) => setCq(e.target.value)} placeholder="Filter cuisines" className="mb-2 h-10 w-full rounded-lg border border-rule-strong bg-ivory px-3 text-[14px] outline-none focus-visible:border-terracotta" aria-label="Filter cuisine list" />
        <div className="thin-scroll h-[200px] overflow-y-auto rounded-lg border border-rule bg-ivory">
          {regionTraditions.map((t) => (
            <button key={t.slug} type="button" onClick={() => set({ cuisine: f.tradition === t.slug ? null : t.slug })} aria-pressed={f.tradition === t.slug} className={cn("flex w-full items-center gap-3 px-3 py-2 text-left text-[14px] hover:bg-paper-2/60", f.tradition === t.slug && "bg-paper-2")}>
              <span className="size-2 rounded-full" style={{ background: regionInk(t.region) }} />
              <span className={cn("flex-1", t.parent && "pl-3 text-ink-2")}>{t.name}</span>
              {f.tradition === t.slug && <span className="text-[12px] text-terracotta">Selected</span>}
            </button>
          ))}
        </div>
      </section>

      <section className="mb-7">
        <div className="label-mono mb-3">Country of origin</div>
        <select value={f.country ?? ""} onChange={(e) => set({ country: e.target.value || null })} className="h-11 w-full rounded-lg border border-rule-strong bg-ivory px-3 text-[14px]" aria-label="Country of origin">
          <option value="">Any country</option>
          {countries.map(([code, name]) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </select>
      </section>

      <section className="mb-7">
        <div className="label-mono mb-3">Budget</div>
        <div className="flex gap-2">
          <Pill on={!f.maxPrice} onClick={() => set({ price: null })}>
            Any
          </Pill>
          {[1, 2, 3].map((p) => (
            <Pill key={p} on={f.maxPrice === p} onClick={() => set({ price: p })}>
              Up to {"$".repeat(p)}
            </Pill>
          ))}
        </div>
        <p className="mt-2 text-[12.5px] text-ink-3">Most places don't publish prices; those without one are still shown.</p>
      </section>

      <section>
        <div className="label-mono mb-3">Dietary</div>
        <div className="flex flex-wrap gap-2">
          {DIETS.map(([k, l]) => {
            const on = f.diet?.includes(k) ?? false
            return (
              <Pill key={k} on={on} onClick={() => set({ diet: (on ? f.diet!.filter((d) => d !== k) : [...(f.diet ?? []), k]).join(",") || null })}>
                {l}
              </Pill>
            )
          })}
        </div>
        <p className="mt-2 text-[12.5px] text-ink-3">Based on what restaurants list on OpenStreetMap and our editors' notes. Always confirm with the restaurant.</p>
      </section>
    </Panel>
  )
}

function Pill({ on, onClick, children, ink }: { on: boolean; onClick: () => void; children: React.ReactNode; ink?: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn("h-9 rounded-full border px-3.5 text-[13.5px] transition-colors", on ? "border-transparent text-ivory" : "border-rule-strong text-ink-2 hover:text-ink")}
      style={on ? { background: ink ?? "var(--ink)" } : undefined}
    >
      {children}
    </button>
  )
}
