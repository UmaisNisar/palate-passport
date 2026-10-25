import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { Link } from "react-router"
import { AnimatePresence, motion } from "motion/react"
import { ArrowUpRight, Check, ChevronDown, Search, SlidersHorizontal, X } from "lucide-react"
import { EmptyState, ErrorState, OsmCredit, Shimmer } from "@/components/bits"
import { LazyMap as MapView } from "@/components/LazyMap"
import { Panel } from "@/components/Panel"
import { Stamp, regionInk } from "@/components/stamp/Stamp"
import { Button } from "@/components/ui/button"
import { Slider } from "@/components/ui/slider"
import { distance, price } from "@/lib/format"
import { useDebounced, useOnVisible, useReducedMotion, useStuck } from "@/lib/hooks"
import { useLocationState } from "@/lib/location"
import { useCatalog, useDiscover, usePassport, type DiscoverFilters } from "@/lib/queries"
import type { RestaurantCard, Tradition } from "@/lib/types"
import { cn } from "@/lib/utils"
import { DIETS, useFilters, type SetFilters } from "@/pages/ExplorePage"
import { ResultCard, useSaveToggle } from "./cards"
import { Chip, PhotoFrame, Segmented, useCuisinePhoto } from "./kit"

const SORTS = [
  ["recommended", "Recommended"],
  ["distance", "Nearest"],
  ["name", "A–Z"],
] as const
const RADII = [1, 2, 3, 5, 8, 10, 15, 25]

/**
 * Explore on a phone: one big search field, a rail of cuisines to tap, a handful of quick
 * toggles, and everything else tucked into a filter sheet. List and map are separate full
 * views that share the same filters (they live in the URL, so Back keeps them).
 */
export function MobileExplore() {
  const { f, set, params } = useFilters()
  const loc = useLocationState()
  const { data: cat } = useCatalog()
  const [q, setQ] = useState(f.q ?? "")
  const dq = useDebounced(q, 350)
  const filters = useMemo(() => ({ ...f, q: dq.trim() || undefined }), [f, dq])
  const discover = useDiscover(filters, 20)
  const view = params.get("view") === "map" ? "map" : "list"
  const [sheet, setSheet] = useState(false)
  const header = useRef<HTMLDivElement>(null)
  const [watch, stuck] = useStuck<HTMLDivElement>()
  const headerRef = useCallback((n: HTMLDivElement | null) => {
    header.current = n
    watch(n)
  }, [watch])
  const [headerH, setHeaderH] = useState(0)

  // The map view starts where the (sticky) header ends on screen, wherever that is.
  useLayoutEffect(() => {
    const el = header.current
    if (!el) return
    const measure = () => setHeaderH(Math.round(el.getBoundingClientRect().bottom))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    window.addEventListener("scroll", measure, { passive: true })
    return () => {
      ro.disconnect()
      window.removeEventListener("scroll", measure)
    }
  }, [view])

  const items = useMemo(() => discover.data?.pages.flatMap((p) => p.items) ?? [], [discover.data])
  const first = discover.data?.pages[0]
  const activeTradition = f.tradition ? cat?.bySlug.get(f.tradition) : undefined
  const sheetCount = [f.region, f.country, f.maxPrice, f.diet?.length ? 1 : undefined].filter(Boolean).length
  const suggestions = useSuggestions(q, cat?.traditions ?? [])

  const more = useCallback(() => {
    if (discover.hasNextPage && !discover.isFetchingNextPage) void discover.fetchNextPage()
  }, [discover])
  const sentinel = useOnVisible<HTMLDivElement>(more, view === "list" && !!discover.hasNextPage)

  const clearAll = () => set({ cuisine: null, region: null, country: null, price: null, diet: null, open: null, new: null, picks: null, saved: null })

  return (
    <div className="mx-auto max-w-2xl">
      <div ref={headerRef} data-stuck={stuck} className="sticky-bar sticky top-0 z-30" style={{ paddingTop: "calc(env(safe-area-inset-top) + 12px)" }}>
        <div className="flex gap-2 px-4">
          <label className="flex h-12 min-w-0 flex-1 items-center gap-2.5 rounded-full border border-rule-strong bg-ivory px-4 focus-within:border-terracotta">
            <Search className="size-[18px] shrink-0 text-ink-3" />
            <input
              type="search"
              value={q}
              onChange={(e) => {
                setQ(e.target.value)
                set({ q: e.target.value || null })
              }}
              placeholder="Restaurant, cuisine, dish, country"
              enterKeyHint="search"
              autoCorrect="off"
              onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
              className="min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-ink-3 [&::-webkit-search-cancel-button]:hidden"
              aria-label="Search restaurants, cuisines, dishes or countries"
            />
            {q && (
              <button
                type="button"
                onClick={() => {
                  setQ("")
                  set({ q: null })
                }}
                aria-label="Clear search"
                className="-mr-2 grid size-9 place-items-center text-ink-3"
              >
                <X className="size-4" />
              </button>
            )}
          </label>
          <button type="button" onClick={() => setSheet(true)} className="press relative grid size-12 shrink-0 place-items-center rounded-full border border-rule-strong" aria-label={`More filters${sheetCount ? `, ${sheetCount} active` : ""}`}>
            <SlidersHorizontal className="size-[18px]" />
            {sheetCount > 0 && <span className="absolute -top-0.5 -right-0.5 grid size-5 place-items-center rounded-full bg-terracotta text-[11px] text-primary-foreground">{sheetCount}</span>}
          </button>
        </div>

        {view === "list" && !q && <CuisineRail active={f.tradition} onPick={(slug) => set({ cuisine: f.tradition === slug ? null : slug })} />}

        <div className="scroll-x mt-2.5 flex gap-2 overflow-x-auto px-4">
          {activeTradition && (
            <Chip on ink={regionInk(activeTradition.region)} onClick={() => set({ cuisine: null })} label={`Remove ${activeTradition.name} filter`}>
              {activeTradition.name} <X className="size-3.5" />
            </Chip>
          )}
          <SelectChip label="Sort" value={f.sort ?? "recommended"} options={SORTS.map(([v, l]) => [v, l])} onChange={(v) => set({ sort: v === "recommended" ? null : v })} />
          <Chip on={!!f.openNow} onClick={() => set({ open: !f.openNow })}>Open now</Chip>
          <Chip on={!!f.unstampedOnly} onClick={() => set({ new: !f.unstampedOnly })}>New stamps</Chip>
          <Chip on={!!f.curatedOnly} onClick={() => set({ picks: !f.curatedOnly })}>Editor's picks</Chip>
          <Chip on={!!f.savedOnly} onClick={() => set({ saved: !f.savedOnly })}>Saved</Chip>
          <SelectChip label="Distance" value={String(f.radiusKm)} options={RADII.map((r) => [String(r), `${r} km`])} onChange={(v) => set({ km: v })} />
          <div className="w-1 shrink-0" aria-hidden />
        </div>

        <div className="flex items-center justify-between gap-3 px-4 pt-2 pb-2.5">
          <span className="min-w-0 truncate text-[12.5px] text-ink-3" aria-live="polite">
            {first ? `${first.total} place${first.total === 1 ? "" : "s"} · within ${f.radiusKm} km of ${loc.label}` : " "}
            {first?.coverage.status === "updating" && " · gathering more…"}
          </span>
          <Segmented
            label="View"
            value={view}
            onChange={(v) => set({ view: v === "map" ? "map" : null })}
            options={[
              ["list", "List"],
              ["map", "Map"],
            ]}
            className="shrink-0 [&_button]:h-8 [&_button]:text-[13px]"
          />
        </div>
      </div>

      {view === "list" ? (
        <div className="px-4">
          {suggestions.length > 0 && (
            <section className="border-b border-rule py-3" aria-label="Suggestions">
              <div className="label-mono mb-1">Looking for…</div>
              <ul>
                {suggestions.map((s) => (
                  <li key={s.key}>
                    <button
                      type="button"
                      onClick={() => {
                        setQ("")
                        set({ q: null, ...(s.country ? { country: s.country } : { cuisine: s.slug }) })
                      }}
                      className="press flex min-h-12 w-full items-center gap-3 text-left"
                    >
                      <span className="size-2 shrink-0 rounded-full" style={{ background: regionInk(s.region) }} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-medium">{s.title}</span>
                        <span className="block truncate text-[12.5px] text-ink-3">{s.detail}</span>
                      </span>
                      <ArrowUpRight className="size-4 shrink-0 text-ink-3" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {discover.isLoading && !first ? (
            <div className="divide-y divide-rule">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="flex gap-3.5 py-3.5">
                  <Shimmer className="size-[92px] rounded-xl" />
                  <div className="flex-1 space-y-2 pt-1">
                    <Shimmer className="h-3 w-1/3" />
                    <Shimmer className="h-5 w-3/4" />
                    <Shimmer className="h-3 w-1/2" />
                  </div>
                </div>
              ))}
            </div>
          ) : discover.isError && !first ? (
            <ErrorState message={(discover.error as Error).message} onRetry={() => discover.refetch()} />
          ) : items.length === 0 ? (
            <EmptyState
              art={activeTradition ? <Stamp word={activeTradition.stampWord} motif={activeTradition.motif} region={activeTradition.region} variant="blank" size={96} /> : undefined}
              title={activeTradition ? `No ${activeTradition.name} places within ${f.radiusKm} km` : q ? `Nothing called “${q}” nearby` : "Nothing matches those filters"}
              body={
                f.openNow && first?.hiddenUnknownHours
                  ? `${first.hiddenUnknownHours} places nearby don't list their hours, so “Open now” hides them.`
                  : suggestions.length
                    ? "Try one of the suggestions above."
                    : "Try a wider distance, clear a filter, or explore another neighbourhood."
              }
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  {f.radiusKm < 25 && (
                    <Button variant="outline" size="lg" onClick={() => set({ km: Math.min(25, f.radiusKm * 2) })}>
                      Search {Math.min(25, f.radiusKm * 2)} km
                    </Button>
                  )}
                  <Button variant="ghost" size="lg" onClick={clearAll}>
                    Clear filters
                  </Button>
                </div>
              }
            />
          ) : (
            <>
              <ul aria-label="Restaurants" className="divide-y divide-rule">
                {items.map((c) => (
                  <li key={c.id}>
                    <ResultCard card={c} />
                  </li>
                ))}
              </ul>
              <div ref={sentinel} />
              {discover.hasNextPage && (
                <div className="py-5 text-center">
                  <Button variant="outline" size="lg" onClick={more} disabled={discover.isFetchingNextPage}>
                    {discover.isFetchingNextPage ? "Loading…" : "Show more places"}
                  </Button>
                </div>
              )}
              {f.openNow && !!first?.hiddenUnknownHours && <p className="pb-4 text-center text-[12.5px] text-ink-3">{first.hiddenUnknownHours} nearby places without listed hours are hidden by “Open now”.</p>}
            </>
          )}
          <OsmCredit className="py-8" />
        </div>
      ) : (
        <MapMode items={items} top={headerH} loading={discover.isLoading && !first} />
      )}

      <FilterSheet open={sheet} onOpenChange={setSheet} f={f} set={set} />
    </div>
  )
}

interface Suggestion {
  key: string
  title: string
  detail: string
  region: string
  slug?: string
  country?: string
}

/** Turns a typed word into cuisines, dishes and countries we know — honest shortcuts, not guesses about menus. */
function useSuggestions(q: string, traditions: Tradition[]): Suggestion[] {
  return useMemo(() => {
    const term = q.trim().toLowerCase()
    if (term.length < 2) return []
    const out: Suggestion[] = []
    const seen = new Set<string>()
    const push = (s: Suggestion) => {
      if (!seen.has(s.key) && out.length < 5) {
        seen.add(s.key)
        out.push(s)
      }
    }
    for (const t of traditions) if (t.name.toLowerCase().includes(term)) push({ key: `c-${t.slug}`, title: t.name, detail: `Cuisine · ${t.origin}`, region: t.region, slug: t.slug })
    for (const t of traditions)
      for (const d of t.dishes)
        if (d.name.toLowerCase().includes(term)) push({ key: `d-${t.slug}-${d.name}`, title: d.name, detail: `A ${t.name} dish — show ${t.name} places`, region: t.region, slug: t.slug })
    for (const t of traditions)
      for (const c of t.countries)
        if (c.name.toLowerCase().includes(term)) push({ key: `k-${c.code}`, title: c.name, detail: "Every cuisine from this country", region: t.region, country: c.code })
    return out
  }, [q, traditions])
}

/** Round photographs of cuisines, like tabs in a travel guide. Unstamped ones come first. */
function CuisineRail({ active, onPick }: { active?: string; onPick: (slug: string) => void }) {
  const { data: cat } = useCatalog()
  const { data: passport } = usePassport()
  const list = useMemo(() => {
    if (!cat) return []
    const stamped = new Set(passport?.entries.map((e) => e.slug))
    const top = cat.traditions.filter((t) => !t.parent)
    const sorted = [...top.filter((t) => !stamped.has(t.slug)), ...top.filter((t) => stamped.has(t.slug))]
    const a = active ? cat.bySlug.get(active) : undefined
    return a ? [a, ...sorted.filter((t) => t.slug !== a.slug)] : sorted
  }, [cat, passport, active])
  if (!cat) return <div className="h-[92px]" />
  return (
    <div className="scroll-x mt-3 flex gap-1 overflow-x-auto px-3" role="list" aria-label="Browse by cuisine">
      {list.map((t) => (
        <RailItem key={t.slug} t={t} on={active === t.slug} stamped={!!passport?.entries.some((e) => e.slug === t.slug)} onPick={() => onPick(t.slug)} />
      ))}
    </div>
  )
}

function RailItem({ t, on, stamped, onPick }: { t: Tradition; on: boolean; stamped: boolean; onPick: () => void }) {
  const { photo } = useCuisinePhoto(t.slug)
  const ink = regionInk(t.region)
  return (
    <button type="button" role="listitem" aria-pressed={on} onClick={onPick} className="press flex w-[70px] shrink-0 flex-col items-center gap-1.5 pb-0.5" aria-label={`${t.name}${stamped ? ", stamped" : ""}`}>
      <span className="relative rounded-full p-[2.5px]" style={{ boxShadow: on ? `0 0 0 2px ${ink}` : `0 0 0 1px var(--rule-strong)` }}>
        <PhotoFrame photo={photo} tradition={t} width={330} className="size-[56px] rounded-full" />
        {stamped && (
          <span className="absolute -right-0.5 -bottom-0.5 grid size-5 place-items-center rounded-full border-2 border-paper bg-gold text-[#1b1406]">
            <Check className="size-3" strokeWidth={3} />
          </span>
        )}
      </span>
      <span className={cn("line-clamp-1 w-full text-center text-[11.5px] leading-tight", on ? "font-semibold text-ink" : "text-ink-2")}>{t.name}</span>
    </button>
  )
}

/** A chip that opens the phone's own picker. */
function SelectChip({ label, value, options, onChange }: { label: string; value: string; options: (readonly [string, string])[]; onChange: (v: string) => void }) {
  const current = options.find(([v]) => v === value)?.[1] ?? value
  return (
    <label className="press relative inline-flex h-9 shrink-0 items-center gap-1 rounded-full border border-rule-strong px-3.5 text-[13.5px] whitespace-nowrap text-ink">
      <span className="text-ink-3">{label}:</span> {current}
      <ChevronDown className="size-3.5 text-ink-3" />
      <select value={value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 opacity-0" aria-label={label}>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  )
}

/** The map as its own full view, with a compact preview for the tapped pin. */
function MapMode({ items, top, loading }: { items: RestaurantCard[]; top: number; loading: boolean }) {
  const loc = useLocationState()
  const [active, setActive] = useState<string | null>(null)
  const card = items.find((i) => i.id === active)
  const reduced = useReducedMotion()
  return (
    <div className="pp-map-under-nav fixed inset-x-0 bottom-0 z-10" style={{ top }}>
      <MapView items={items} center={loc} activeId={active} onSelect={setActive} className="size-full" />
      {loading && <div className="absolute top-3 left-1/2 -translate-x-1/2 rounded-full bg-ivory px-3 py-1.5 text-[12.5px] text-ink-2 shadow">Loading places…</div>}
      <AnimatePresence>
        {card && (
          <motion.div
            key={card.id}
            initial={reduced ? { opacity: 0 } : { y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={reduced ? { opacity: 0 } : { y: 40, opacity: 0 }}
            transition={{ type: "spring", stiffness: 420, damping: 36 }}
            className="absolute inset-x-3"
            style={{ bottom: "calc(var(--nav-clear) + 30px)" }}
          >
            <MapPreview card={card} onClose={() => setActive(null)} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function MapPreview({ card, onClose }: { card: RestaurantCard; onClose: () => void }) {
  const tag = card.cuisines[0]
  const { photo, tradition } = useCuisinePhoto(tag?.slug, card.id)
  const { saved, flip } = useSaveToggle(card)
  return (
    <div className="relative flex items-stretch overflow-hidden rounded-2xl border border-rule bg-ivory shadow-[0_18px_44px_-18px_rgb(var(--shadow-ink)/0.65)]">
      <Link to={`/r/${card.id}`} className="press flex min-w-0 flex-1 gap-3 p-2.5">
        <PhotoFrame photo={photo} tradition={tradition} width={330} className="size-[84px] shrink-0 rounded-xl" />
        <div className="min-w-0 flex-1 py-0.5 pr-14">
          <div className="truncate font-mono text-[10.5px] font-medium tracking-[0.1em] uppercase" style={{ color: regionInk(tag?.region ?? "europe") }}>
            {card.cuisines.map((c) => c.name).slice(0, 2).join(" · ")}
          </div>
          <div className="line-clamp-2 font-display text-[17px] leading-tight">{card.name}</div>
          <div className="mt-0.5 truncate text-[12.5px] text-ink-2">{[distance(card.distanceKm), card.neighbourhood, price(card.price)].filter(Boolean).join(" · ")}</div>
          <div className="mt-0.5 text-[12px] font-medium text-terracotta-deep">View place →</div>
        </div>
      </Link>
      <div className="absolute top-1 right-1 flex">
        <button type="button" onClick={flip} aria-pressed={saved} aria-label={saved ? "Remove from saved" : "Save for later"} className={cn("grid size-11 place-items-center", saved ? "text-gold" : "text-ink-3")}>
          <span className="text-[12px] font-medium">{saved ? "Saved" : "Save"}</span>
        </button>
        <button type="button" onClick={onClose} aria-label="Close preview" className="grid size-11 place-items-center text-ink-3">
          <X className="size-4" />
        </button>
      </div>
    </div>
  )
}

/** Detailed criteria, chosen in a sheet and applied together. */
function FilterSheet({ open, onOpenChange, f, set }: { open: boolean; onOpenChange: (o: boolean) => void; f: DiscoverFilters; set: SetFilters }) {
  const { data: cat } = useCatalog()
  const initial = () => ({ km: f.radiusKm, region: f.region ?? null, cuisine: f.tradition ?? null, country: f.country ?? null, price: f.maxPrice ?? null, diet: f.diet ?? [] })
  const [d, setD] = useState(initial)
  const [cq, setCq] = useState("")
  useEffect(() => {
    if (open) {
      setD(initial())
      setCq("")
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const countries = useMemo(() => {
    const m = new Map<string, string>()
    for (const t of cat?.traditions ?? []) for (const c of t.countries) m.set(c.code, c.name)
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]))
  }, [cat])
  const cuisines = cat?.traditions.filter((t) => (!d.region || t.region === d.region) && (!cq || t.name.toLowerCase().includes(cq.toLowerCase()))) ?? []

  return (
    <Panel
      open={open}
      onOpenChange={onOpenChange}
      title="Filters"
      footer={
        <div className="flex gap-2.5">
          <Button variant="ghost" size="lg" onClick={() => setD({ km: 5, region: null, cuisine: null, country: null, price: null, diet: [] })}>
            Reset
          </Button>
          <Button
            size="lg"
            className="flex-1"
            onClick={() => {
              set({ km: d.km === 5 ? null : d.km, region: d.region, cuisine: d.cuisine, country: d.country, price: d.price, diet: d.diet.join(",") || null })
              onOpenChange(false)
            }}
          >
            Show places
          </Button>
        </div>
      }
    >
      <section className="mb-8">
        <div className="mb-3 flex items-baseline justify-between">
          <span className="label-mono">Distance</span>
          <span className="text-[15px] font-medium tabular">{d.km} km</span>
        </div>
        <Slider value={[d.km]} min={1} max={25} step={1} onValueChange={(v) => setD({ ...d, km: v[0] })} aria-label="Search radius in kilometres" className="py-2" />
      </section>

      <section className="mb-8">
        <div className="label-mono mb-3">Region</div>
        <div className="flex flex-wrap gap-2">
          <Chip on={!d.region} onClick={() => setD({ ...d, region: null })}>
            Everywhere
          </Chip>
          {cat?.regions.map((r) => (
            <Chip key={r.id} on={d.region === r.id} ink={regionInk(r.id)} onClick={() => setD({ ...d, region: d.region === r.id ? null : r.id, cuisine: null })}>
              {r.name}
            </Chip>
          ))}
        </div>
      </section>

      <section className="mb-8">
        <div className="label-mono mb-3">Cuisine</div>
        <input
          value={cq}
          onChange={(e) => setCq(e.target.value)}
          placeholder="Filter cuisines"
          className="mb-2 h-11 w-full rounded-xl border border-rule-strong bg-ivory px-3.5 text-[16px] outline-none focus-visible:border-terracotta"
          aria-label="Filter the cuisine list"
        />
        <div className="h-[232px] overflow-y-auto overscroll-contain rounded-xl border border-rule bg-ivory">
          {cuisines.map((t) => (
            <button
              key={t.slug}
              type="button"
              onClick={() => setD({ ...d, cuisine: d.cuisine === t.slug ? null : t.slug })}
              aria-pressed={d.cuisine === t.slug}
              className={cn("flex min-h-11 w-full items-center gap-3 px-3.5 text-left text-[15px]", d.cuisine === t.slug && "bg-paper-2")}
            >
              <span className="size-2 shrink-0 rounded-full" style={{ background: regionInk(t.region) }} />
              <span className={cn("flex-1", t.parent && "pl-3 text-ink-2")}>{t.name}</span>
              {d.cuisine === t.slug && <Check className="size-4 text-terracotta" />}
            </button>
          ))}
        </div>
      </section>

      <section className="mb-8">
        <label htmlFor="f-country" className="label-mono mb-3 block">
          Country of origin
        </label>
        <select id="f-country" value={d.country ?? ""} onChange={(e) => setD({ ...d, country: e.target.value || null })} className="h-12 w-full rounded-xl border border-rule-strong bg-ivory px-3.5 text-[16px]">
          <option value="">Any country</option>
          {countries.map(([code, name]) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </select>
      </section>

      <section className="mb-8">
        <div className="label-mono mb-3">Budget</div>
        <div className="flex flex-wrap gap-2">
          <Chip on={!d.price} onClick={() => setD({ ...d, price: null })}>
            Any
          </Chip>
          {[1, 2, 3].map((p) => (
            <Chip key={p} on={d.price === p} onClick={() => setD({ ...d, price: p })}>
              Up to {"$".repeat(p)}
            </Chip>
          ))}
        </div>
        <p className="mt-2 text-[12.5px] text-ink-3">Most places don't publish prices; those without one are still shown.</p>
      </section>

      <section>
        <div className="label-mono mb-3">Dietary</div>
        <div className="flex flex-wrap gap-2">
          {DIETS.map(([k, l]) => {
            const on = d.diet.includes(k)
            return (
              <Chip key={k} on={on} onClick={() => setD({ ...d, diet: on ? d.diet.filter((x) => x !== k) : [...d.diet, k] })}>
                {l}
              </Chip>
            )
          })}
        </div>
        <p className="mt-2 text-[12.5px] text-ink-3">Based on what restaurants list on OpenStreetMap and our editors' notes. Always confirm with the restaurant.</p>
      </section>
    </Panel>
  )
}
