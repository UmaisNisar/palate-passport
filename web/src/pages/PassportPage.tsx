import { lazy, useMemo, useState } from "react"
import { Link } from "react-router"
import { AnimatePresence, LayoutGroup, motion } from "motion/react"
import { Search } from "lucide-react"
import { ErrorState, Shimmer } from "@/components/bits"
import { Emblem } from "@/components/layout/Brand"
import { RegionProgress } from "@/components/layout/RegionProgress"
import { Stamp, regionInk } from "@/components/stamp/Stamp"
import { formatDay, formatInstant, plural } from "@/lib/format"
import { useIsDesktop, useStuck } from "@/lib/hooks"
import { useCatalog, useMe, usePassport } from "@/lib/queries"
import type { Me, Passport, PassportEntry, Tradition } from "@/lib/types"
import { cn } from "@/lib/utils"

type Show = "all" | "collected" | "todo"

const MobilePassport = lazy(() => import("@/mobile/MobilePassport").then((m) => ({ default: m.MobilePassport })))

export function PassportPage() {
  return useIsDesktop() ? <DesktopPassport /> : <MobilePassport />
}

function DesktopPassport() {
  const { data: me } = useMe()
  const passportQ = usePassport()
  const catQ = useCatalog()
  const [show, setShow] = useState<Show>("all")
  const [q, setQ] = useState("")
  const [region, setRegion] = useState<string | null>(null)

  const entries = useMemo(() => new Map((passportQ.data?.entries ?? []).map((e) => [e.slug, e])), [passportQ.data])
  const [bar, stuck] = useStuck<HTMLDivElement>()

  if (passportQ.isError || catQ.isError) return <ErrorState className="mt-20" onRetry={() => { passportQ.refetch(); catQ.refetch() }} />
  const cat = catQ.data
  const passport = passportQ.data

  return (
    <div className="mx-auto max-w-[1160px] px-4 pt-6 sm:px-6 lg:px-10 lg:pt-12">
      {me && passport && cat ? <HolderPage me={me} passport={passport} regions={cat.regions} traditions={cat.traditions} entries={entries} /> : <Shimmer className="h-[300px] rounded-2xl" />}

      <div ref={bar} data-stuck={stuck} className="sticky-bar sticky top-14 z-20 -mx-4 mt-10 px-4 py-3 sm:-mx-6 sm:px-6 lg:top-0 lg:-mx-10 lg:px-10">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-full border border-rule-strong p-0.5" role="tablist" aria-label="Show">
            {(
              [
                ["all", "All"],
                ["collected", "Collected"],
                ["todo", "To discover"],
              ] as const
            ).map(([k, l]) => (
              <button key={k} role="tab" aria-selected={show === k} onClick={() => setShow(k)} className={cn("relative h-8 rounded-full px-3.5 text-[13px] font-medium transition-colors", show === k ? "text-paper" : "text-ink-2 hover:text-ink")}>
                {show === k && <motion.span layoutId="show-pill" className="absolute inset-0 rounded-full bg-ink" transition={{ type: "spring", stiffness: 500, damping: 38 }} />}
                <span className="relative">{l}</span>
              </button>
            ))}
          </div>
          <label className="flex h-9 min-w-[180px] flex-1 items-center gap-2 rounded-full border border-rule-strong bg-ivory px-3.5 focus-within:border-terracotta sm:max-w-[280px]">
            <Search className="size-4 text-ink-3" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a cuisine" className="min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-ink-3" aria-label="Find a cuisine" />
          </label>
        </div>
        <div className="scroll-x -mx-4 mt-3 flex gap-1.5 overflow-x-auto px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0">
          <RegionTab active={!region} onClick={() => setRegion(null)} label="All pages" />
          {cat?.regions.map((r) => (
            <RegionTab key={r.id} active={region === r.id} onClick={() => setRegion(region === r.id ? null : r.id)} label={r.name} ink={regionInk(r.id)} />
          ))}
        </div>
      </div>

      {!cat || !passport ? (
        <div className="mt-8 grid grid-cols-3 gap-6 sm:grid-cols-5">
          {Array.from({ length: 10 }).map((_, i) => (
            <Shimmer key={i} className="aspect-square rounded-full" />
          ))}
        </div>
      ) : (
        <LayoutGroup>
          <div className="mt-8 space-y-8">
            {cat.regions
              .filter((r) => !region || r.id === region)
              .map((r) => {
                const term = q.trim().toLowerCase()
                const list = cat.traditions.filter((t) => {
                  if (t.region !== r.id) return false
                  const has = entries.has(t.slug)
                  if (show === "collected" && !has) return false
                  if (show === "todo" && has) return false
                  return !term || t.name.toLowerCase().includes(term) || t.origin.toLowerCase().includes(term)
                })
                if (list.length === 0) return null
                const done = cat.traditions.filter((t) => t.region === r.id && entries.has(t.slug)).length
                return <VisaPage key={r.id} region={r} traditions={list} entries={entries} done={done} />
              })}
            {show === "collected" && entries.size === 0 && (
              <div className="visa-page rounded-2xl border border-rule px-6 py-16 text-center">
                <p className="display-sm">No stamps yet.</p>
                <p className="mx-auto mt-2 max-w-sm text-[14px] text-ink-2">Visit a restaurant, tap “I ate here”, and your first stamp lands on these pages.</p>
                <Link to="/" className="mt-5 inline-block text-[14px] font-medium text-terracotta-deep underline underline-offset-4">
                  Find somewhere to start
                </Link>
              </div>
            )}
          </div>
        </LayoutGroup>
      )}
    </div>
  )
}

function RegionTab({ active, onClick, label, ink }: { active: boolean; onClick: () => void; label: string; ink?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn("inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] transition-colors", active ? "bg-paper-2 font-medium text-ink" : "text-ink-2 hover:text-ink")}
    >
      {ink && <span className="size-2 rounded-full" style={{ background: ink }} />}
      {label}
    </button>
  )
}

function passportNo(id: string) {
  return id.replace(/-/g, "").slice(0, 9).toUpperCase()
}

function mrzName(name: string) {
  return name
    .normalize("NFD")
    .replace(/[^\p{L}\s]/gu, "")
    .toUpperCase()
    .trim()
    .replace(/\s+/g, "<")
    .slice(0, 28)
}

/** The data page: the first page of any passport, here holding the journey's totals. */
function HolderPage({ me, passport, regions, traditions, entries }: { me: Me; passport: Passport; regions: { id: string; name: string }[]; traditions: Tradition[]; entries: Map<string, PassportEntry> }) {
  const first = [...passport.entries].sort((a, b) => a.firstExperiencedOn.localeCompare(b.firstExperiencedOn))[0]
  const line1 = `P<PAL${mrzName(me.isGuest ? "Guest Traveller" : me.displayName)}<<`.padEnd(44, "<")
  const line2 = `${passportNo(me.id)}<${String(passport.stamped).padStart(2, "0")}${String(passport.countries).padStart(2, "0")}<<WORLD<KITCHENS`.padEnd(44, "<")
  return (
    <section className="overflow-hidden rounded-2xl border border-rule bg-ivory" aria-label="Passport holder page">
      <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="relative p-6 sm:p-8">
          <div className="guilloche pointer-events-none absolute inset-0 opacity-80" aria-hidden />
          <div className="relative">
            <div className="flex items-center gap-3">
              <Emblem className="size-11" />
              <div>
                <div className="label-mono">Culinary passport · Passeport culinaire</div>
                <div className="font-display text-[22px] italic" style={{ fontVariationSettings: '"SOFT" 100, "WONK" 1' }}>
                  Palate Passport
                </div>
              </div>
            </div>
            <dl className="mt-8 grid grid-cols-2 gap-x-6 gap-y-5">
              <Field label="Holder" value={me.isGuest ? "Guest traveller" : me.displayName} wide />
              <Field label="Passport no." value={passportNo(me.id)} mono />
              <Field label="Date of issue" value={formatInstant(me.createdAt)} />
              <Field label="First stamp" value={first ? formatDay(first.firstExperiencedOn) : "Awaiting"} />
              <Field label="Home kitchen" value={me.preferences.homeLabel?.split(",")[0] ?? "Not set"} />
            </dl>
          </div>
        </div>
        <div className="border-t border-rule p-6 sm:p-8 lg:border-t-0 lg:border-l">
          <div className="flex items-end gap-3">
            <motion.span key={passport.stamped} initial={{ y: 8, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="font-display text-[72px] leading-[0.85] tabular" style={{ fontVariationSettings: '"SOFT" 80' }}>
              {passport.stamped}
            </motion.span>
            <span className="pb-1 text-[15px] text-ink-2">
              of {passport.total} cuisines
              <br />
              {plural(passport.countries, "country", "countries")} · {plural(passport.regions, "region")}
            </span>
          </div>
          <RegionProgress className="mt-5 h-2" />
          <ul className="mt-6 grid grid-cols-2 gap-x-6 gap-y-2.5">
            {regions.map((r) => {
              const total = traditions.filter((t) => t.region === r.id).length
              const done = traditions.filter((t) => t.region === r.id && entries.has(t.slug)).length
              return (
                <li key={r.id} className="flex items-center gap-2 text-[13px]">
                  <span className="size-2 shrink-0 rounded-full" style={{ background: regionInk(r.id), opacity: done ? 1 : 0.35 }} />
                  <span className="min-w-0 flex-1 truncate text-ink-2">{r.name}</span>
                  <span className="font-mono text-[12px] text-ink-3 tabular">
                    {done}/{total}
                  </span>
                </li>
              )
            })}
          </ul>
        </div>
      </div>
      <div className="border-t border-rule bg-paper-2/50 px-6 py-3 sm:px-8" aria-hidden>
        <div className="mrz">{line1}</div>
        <div className="mrz">{line2}</div>
      </div>
    </section>
  )
}

function Field({ label, value, mono, wide }: { label: string; value: string; mono?: boolean; wide?: boolean }) {
  return (
    <div className={wide ? "col-span-2" : undefined}>
      <dt className="label-mono">{label}</dt>
      <dd className={cn("mt-0.5 truncate text-[16px]", mono ? "font-mono tracking-wider" : "font-display")}>{value}</dd>
    </div>
  )
}

function VisaPage({ region, traditions, entries, done }: { region: { id: string; name: string; total: number }; traditions: Tradition[]; entries: Map<string, PassportEntry>; done: number }) {
  const ink = regionInk(region.id)
  return (
    <motion.section layout="position" className="visa-page overflow-hidden rounded-2xl border border-rule" aria-labelledby={`region-${region.id}`}>
      <header className="flex items-baseline gap-3 border-b-2 px-5 pt-5 pb-3 sm:px-7" style={{ borderColor: ink }}>
        <h2 id={`region-${region.id}`} className="display-md" style={{ color: ink }}>
          {region.name}
        </h2>
        <span className="ml-auto font-mono text-[12px] text-ink-3 tabular">
          {done} / {region.total}
        </span>
      </header>
      <ul className="grid grid-cols-3 gap-x-2 gap-y-6 px-3 py-6 sm:grid-cols-4 sm:px-6 md:grid-cols-5 lg:grid-cols-6">
        <AnimatePresence mode="popLayout" initial={false}>
          {traditions.map((t) => (
            <StampTile key={t.slug} t={t} entry={entries.get(t.slug)} />
          ))}
        </AnimatePresence>
      </ul>
    </motion.section>
  )
}

function StampTile({ t, entry }: { t: Tradition; entry?: PassportEntry }) {
  return (
    <motion.li layout initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }} transition={{ duration: 0.22 }}>
      <Link to={`/cuisine/${t.slug}`} className="group flex flex-col items-center rounded-xl px-1 pt-1 pb-2 text-center focus-visible:outline-2" aria-label={`${t.name}${entry ? `, stamped ${formatDay(entry.firstExperiencedOn)}` : ", not yet stamped"}`}>
        <motion.div whileHover={{ y: -3, rotate: entry ? 0 : -2 }} transition={{ type: "spring", stiffness: 400, damping: 20 }} className="w-full max-w-[112px]">
          <Stamp word={t.stampWord} motif={t.motif} region={t.region} variant={entry ? "inked" : "blank"} date={entry?.firstExperiencedOn} rotation={entry?.rotation} size="100%" />
        </motion.div>
        <div className={cn("mt-2 text-[13px] leading-tight font-medium", entry ? "text-ink" : "text-ink-2")}>{t.name}</div>
        <div className="mt-0.5 h-4 text-[11.5px] text-ink-3">
          <span className="group-hover:hidden">{entry ? (entry.visitCount > 1 ? `${entry.visitCount} visits` : formatDay(entry.firstExperiencedOn)) : ""}</span>
          <span className="hidden truncate group-hover:inline">{t.origin.split(",")[0]}</span>
        </div>
      </Link>
    </motion.li>
  )
}
