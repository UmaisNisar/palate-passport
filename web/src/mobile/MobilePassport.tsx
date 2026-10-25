import { useEffect, useMemo, useRef, useState } from "react"
import { Link } from "react-router"
import { Search, X } from "lucide-react"
import { ErrorState, Shimmer } from "@/components/bits"
import { Emblem } from "@/components/layout/Brand"
import { RegionProgress } from "@/components/layout/RegionProgress"
import { Stamp, regionInk } from "@/components/stamp/Stamp"
import { formatDay, plural } from "@/lib/format"
import { useStuck } from "@/lib/hooks"
import { useCatalog, useMe, usePassport } from "@/lib/queries"
import type { PassportEntry, Region, Tradition } from "@/lib/types"
import { cn } from "@/lib/utils"
import { Segmented } from "./kit"

type Show = "all" | "found" | "todo"

/**
 * The passport on a phone: the cover with your totals, then one visa page per region that you
 * swipe through like turning pages. Filters narrow each page; search finds any cuisine or country.
 */
export function MobilePassport() {
  const { data: me } = useMe()
  const passportQ = usePassport()
  const catQ = useCatalog()
  const [show, setShow] = useState<Show>("all")
  const [q, setQ] = useState("")
  const [searching, setSearching] = useState(false)
  const entries = useMemo(() => new Map((passportQ.data?.entries ?? []).map((e) => [e.slug, e])), [passportQ.data])
  const [bar, stuck] = useStuck<HTMLDivElement>()

  if (passportQ.isError || catQ.isError)
    return (
      <ErrorState
        className="mt-20"
        onRetry={() => {
          void passportQ.refetch()
          void catQ.refetch()
        }}
      />
    )
  const cat = catQ.data
  const passport = passportQ.data
  const term = q.trim().toLowerCase()
  const keep = (t: Tradition) => (show === "all" ? true : show === "found" ? entries.has(t.slug) : !entries.has(t.slug))

  return (
    <div className="mx-auto max-w-2xl">
      <Cover name={me?.isGuest ? "Guest traveller" : (me?.displayName ?? "")} id={me?.id ?? ""} stamped={passport?.stamped} total={passport?.total ?? cat?.traditions.length} countries={passport?.countries} regions={passport?.regions} recent={passport?.entries} />

      <div ref={bar} data-stuck={stuck} className="sticky-bar sticky top-0 z-20 px-4 pt-3 pb-3" style={{ paddingTop: "calc(env(safe-area-inset-top) + 10px)" }}>
        {searching ? (
          <label className="flex h-11 items-center gap-2.5 rounded-full border border-terracotta bg-ivory px-4">
            <Search className="size-4 shrink-0 text-ink-3" />
            <input
              autoFocus
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="A cuisine or a country"
              enterKeyHint="search"
              className="min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-ink-3 [&::-webkit-search-cancel-button]:hidden"
              aria-label="Find a cuisine or country"
            />
            <button
              type="button"
              onClick={() => {
                setQ("")
                setSearching(false)
              }}
              className="-mr-2 grid size-9 place-items-center text-ink-3"
              aria-label="Close search"
            >
              <X className="size-4" />
            </button>
          </label>
        ) : (
          <div className="flex items-center justify-between gap-2">
            <Segmented
              label="Show"
              value={show}
              onChange={setShow}
              options={[
                ["all", "All"],
                ["found", "Discovered"],
                ["todo", "To discover"],
              ]}
            />
            <button type="button" onClick={() => setSearching(true)} className="press grid size-11 shrink-0 place-items-center rounded-full border border-rule-strong" aria-label="Find a cuisine or country">
              <Search className="size-[18px]" />
            </button>
          </div>
        )}
      </div>

      {!cat || !passport ? (
        <div className="grid grid-cols-3 gap-4 px-4 pt-6">
          {Array.from({ length: 9 }).map((_, i) => (
            <Shimmer key={i} className="aspect-square rounded-full" />
          ))}
        </div>
      ) : term ? (
        <SearchResults traditions={cat.traditions.filter((t) => keep(t) && (t.name.toLowerCase().includes(term) || t.origin.toLowerCase().includes(term) || t.countries.some((c) => c.name.toLowerCase().includes(term))))} entries={entries} />
      ) : (
        <Pages regions={cat.regions} traditions={cat.traditions} entries={entries} keep={keep} show={show} />
      )}
    </div>
  )
}

function passportNo(id: string) {
  return id.replace(/-/g, "").slice(0, 9).toUpperCase()
}

function Cover({ name, id, stamped, total, countries, regions, recent }: { name: string; id: string; stamped?: number; total?: number; countries?: number; regions?: number; recent?: PassportEntry[] }) {
  const { data: cat } = useCatalog()
  const latest = [...(recent ?? [])].sort((a, b) => b.stampedAt.localeCompare(a.stampedAt)).slice(0, 3)
  const mrz = `P<PAL${name.normalize("NFD").replace(/[^\p{L}\s]/gu, "").toUpperCase().trim().replace(/\s+/g, "<").slice(0, 24)}<<${passportNo(id)}`.padEnd(44, "<")
  return (
    <section className="relative overflow-hidden bg-cover text-cover-ink" style={{ paddingTop: "calc(env(safe-area-inset-top) + 24px)" }} aria-label="Passport cover">
      <div className="guilloche pointer-events-none absolute inset-0 opacity-60" aria-hidden />
      <div className="relative px-5">
        <div className="flex items-center gap-3">
          <Emblem className="size-10" />
          <div className="min-w-0">
            <div className="font-mono text-[10px] tracking-[0.16em] text-gold uppercase">Culinary passport</div>
            <div className="truncate font-display text-[19px] italic" style={{ fontVariationSettings: '"SOFT" 100, "WONK" 1' }}>
              {name || " "}
            </div>
          </div>
        </div>

        <div className="mt-7 flex items-end justify-between gap-3">
          <div>
            <div className="flex items-baseline gap-2">
              <span className="font-display text-[68px] leading-[0.82] tabular" style={{ fontVariationSettings: '"SOFT" 80' }}>
                {stamped ?? "–"}
              </span>
              <span className="pb-1 text-[14px] text-cover-muted">of {total ?? 90}</span>
            </div>
            <div className="mt-2 text-[13px] text-cover-muted">{stamped ? `${plural(countries ?? 0, "country", "countries")} · ${regions ?? 0} of 10 regions` : "Every page is waiting."}</div>
          </div>
          <div className="flex shrink-0 items-center pb-1" aria-hidden>
            {latest.map((e, i) => {
              const t = cat?.bySlug.get(e.slug)
              return t ? (
                <span key={e.slug} className="rounded-full bg-[#f3ede1] p-0.5 shadow-[0_6px_16px_-8px_rgb(0_0_0/0.6)]" style={{ marginLeft: i ? -22 : 0, zIndex: 3 - i }}>
                  <Stamp word={t.stampWord} motif={t.motif} region={t.region} date={e.firstExperiencedOn} rotation={e.rotation} size={62} />
                </span>
              ) : null
            })}
          </div>
        </div>
        <RegionProgress className="mt-5 h-1.5" track="color-mix(in srgb, var(--cover-ink) 14%, transparent)" />
      </div>
      <div className="relative mt-5 border-t border-cover-ink/10 px-5 py-2.5" aria-hidden>
        <div className="mrz !text-cover-muted/80 !text-[10.5px]">{mrz}</div>
      </div>
    </section>
  )
}

function Pages({ regions, traditions, entries, keep, show }: { regions: Region[]; traditions: Tradition[]; entries: Map<string, PassportEntry>; keep: (t: Tradition) => boolean; show: Show }) {
  const scroller = useRef<HTMLDivElement>(null)
  const tabs = useRef<HTMLDivElement>(null)
  const [page, setPage] = useState(() => {
    try {
      return Number(sessionStorage.getItem("pp.passportPage") ?? 0) || 0
    } catch {
      return 0
    }
  })

  // Return to the page you were last looking at.
  useEffect(() => {
    const el = scroller.current
    if (el && page) el.scrollTo({ left: page * el.clientWidth, behavior: "instant" as ScrollBehavior })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    try {
      sessionStorage.setItem("pp.passportPage", String(page))
    } catch {
      /* ignore */
    }
    const tab = tabs.current?.children[page] as HTMLElement | undefined
    tab?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" })
  }, [page])

  const goTo = (i: number) => {
    const el = scroller.current
    if (el) el.scrollTo({ left: i * el.clientWidth, behavior: "smooth" })
  }

  return (
    <div className="pt-3">
      <div ref={tabs} className="scroll-x flex gap-1.5 overflow-x-auto px-4 pb-1" role="tablist" aria-label="Regions">
        {regions.map((r, i) => {
          const done = traditions.filter((t) => t.region === r.id && entries.has(t.slug)).length
          return (
            <button
              key={r.id}
              type="button"
              role="tab"
              aria-selected={page === i}
              onClick={() => goTo(i)}
              className={cn("press inline-flex h-9 shrink-0 items-center gap-2 rounded-full border px-3 text-[13px]", page === i ? "border-transparent text-paper" : "border-rule text-ink-2")}
              style={page === i ? { background: regionInk(r.id) } : undefined}
            >
              {page !== i && <span className="size-2 rounded-full" style={{ background: regionInk(r.id), opacity: done ? 1 : 0.4 }} />}
              {r.name}
              <span className={cn("font-mono text-[11px] tabular", page === i ? "text-paper/80" : "text-ink-3")}>
                {done}/{r.total}
              </span>
            </button>
          )
        })}
      </div>

      <div
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget
          const i = Math.round(el.scrollLeft / el.clientWidth)
          if (i !== page) setPage(i)
        }}
        className="scroll-x mt-3 flex snap-x snap-mandatory items-start overflow-x-auto"
        aria-label="Passport pages — swipe to turn"
      >
        {regions.map((r, i) => {
          const list = traditions.filter((t) => t.region === r.id && keep(t))
          const done = traditions.filter((t) => t.region === r.id && entries.has(t.slug)).length
          return (
            <section key={r.id} className="w-full shrink-0 snap-start snap-always px-4" aria-label={`${r.name}, ${done} of ${r.total} stamped`} aria-hidden={page !== i || undefined}>
              <div className="visa-page overflow-hidden rounded-[20px] border border-rule">
                <header className="flex items-baseline gap-3 border-b-2 px-4 pt-4 pb-2.5" style={{ borderColor: regionInk(r.id) }}>
                  <h2 className="font-display text-[24px] leading-tight" style={{ color: regionInk(r.id) }}>
                    {r.name}
                  </h2>
                  <span className="ml-auto font-mono text-[11px] text-ink-3 tabular">
                    p. {String(i + 1).padStart(2, "0")} · {done}/{r.total}
                  </span>
                </header>
                {list.length === 0 ? (
                  <p className="px-5 py-14 text-center text-[14px] text-ink-2">{show === "found" ? `No ${r.name} stamps yet — swipe on, or find a place nearby.` : `Every ${r.name} stamp is collected. Remarkable.`}</p>
                ) : (
                  <ul className="grid grid-cols-3 gap-x-1 gap-y-5 px-2 pt-5 pb-6 sm:grid-cols-4">
                    {list.map((t) => (
                      <StampCell key={t.slug} t={t} entry={entries.get(t.slug)} tabIndex={page === i ? 0 : -1} />
                    ))}
                  </ul>
                )}
              </div>
            </section>
          )
        })}
      </div>
      <p className="mt-3 text-center text-[12px] text-ink-3" aria-hidden>
        Swipe to turn the page
      </p>
    </div>
  )
}

function StampCell({ t, entry, tabIndex }: { t: Tradition; entry?: PassportEntry; tabIndex?: number }) {
  return (
    <li>
      <Link
        to={`/cuisine/${t.slug}`}
        tabIndex={tabIndex}
        className="press flex flex-col items-center px-0.5 text-center"
        aria-label={`${t.name}${entry ? `, stamped ${formatDay(entry.firstExperiencedOn)}` : ", not yet stamped"}`}
      >
        <Stamp word={t.stampWord} motif={t.motif} region={t.region} variant={entry ? "inked" : "blank"} date={entry?.firstExperiencedOn} rotation={entry?.rotation} size="88%" className="max-w-[112px]" />
        <span className={cn("mt-1.5 line-clamp-2 text-[12.5px] leading-tight font-medium", entry ? "text-ink" : "text-ink-2")}>{t.name}</span>
        <span className="mt-0.5 text-[11px] text-ink-3">{entry ? (entry.visitCount > 1 ? `${entry.visitCount} visits` : formatDay(entry.firstExperiencedOn)) : t.origin.split(",")[0]}</span>
      </Link>
    </li>
  )
}

function SearchResults({ traditions, entries }: { traditions: Tradition[]; entries: Map<string, PassportEntry> }) {
  if (traditions.length === 0) return <p className="px-6 py-16 text-center text-[14px] text-ink-2">No cuisine or country by that name in the passport yet.</p>
  return (
    <ul className="grid grid-cols-3 gap-x-1 gap-y-5 px-3 pt-5 pb-6 sm:grid-cols-4">
      {traditions.map((t) => (
        <StampCell key={t.slug} t={t} entry={entries.get(t.slug)} />
      ))}
    </ul>
  )
}
