import { lazy, useState } from "react"
import { Link } from "react-router"
import { motion } from "motion/react"
import { ArrowRight, LocateFixed, MapPin, X } from "lucide-react"
import { ErrorState, MarginNote, OsmCredit, SectionHeading, Shimmer, Stars } from "@/components/bits"
import { RegionProgress } from "@/components/layout/RegionProgress"
import { useLocationPicker } from "@/components/LocationPicker"
import { RestaurantFeature, RestaurantPostcard, RestaurantRow } from "@/components/restaurant/cards"
import { Stamp, regionInk } from "@/components/stamp/Stamp"
import { Button } from "@/components/ui/button"
import { formatShortDay, greeting, mealOfDay, plural, relativeDay } from "@/lib/format"
import { useIsDesktop } from "@/lib/hooks"
import { location, todayIso, useLocationState } from "@/lib/location"
import { useCatalog, useHome, useMe, usePassport } from "@/lib/queries"
import type { Home, Tradition } from "@/lib/types"

const MobileDiscover = lazy(() => import("@/mobile/MobileDiscover").then((m) => ({ default: m.MobileDiscover })))

export function DiscoverPage() {
  return useIsDesktop() ? <DesktopDiscover /> : <MobileDiscover />
}

function DesktopDiscover() {
  const { data: me } = useMe()
  const loc = useLocationState()
  const home = useHome(me?.preferences.radiusKm ?? 5)
  const name = home.data?.greeting ?? (me && !me.isGuest ? me.displayName : null)
  const now = new Date()

  return (
    <div className="mx-auto max-w-[1160px] px-4 pt-7 sm:px-6 lg:px-10 lg:pt-12">
      <header className="mb-8 lg:mb-10">
        <div className="label-mono mb-3">
          {formatShortDay(todayIso())} · {loc.label}
        </div>
        <h1 className="display-xl max-w-[16ch]">
          {greeting(now)}
          {name ? `, ${name}` : ""}. <span className="display-italic text-terracotta">Where will {mealOfDay(now)} take you?</span>
        </h1>
      </header>

      {loc.source === "default" && <LocationIntro />}

      {home.isError && !home.data ? (
        <ErrorState message={(home.error as Error).message} onRetry={() => home.refetch()} />
      ) : (
        <>
          <section className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
            {home.data?.nextUp ? <RestaurantFeature card={home.data.nextUp} /> : <Shimmer className="h-[300px] rounded-lg" />}
            <PassportSummary />
          </section>

          <Coverage status={home.data?.coverage.status} label={loc.label} />

          {home.data?.featured && <FeaturedCuisine featured={home.data.featured} />}

          <section className="mt-14">
            <SectionHeading
              eyebrow={`Within ${me?.preferences.radiusKm ?? 5} km`}
              title="Worth the walk"
              action={
                <Link to="/explore" className="inline-flex items-center gap-1 text-[14px] font-medium text-terracotta-deep hover:underline">
                  Explore all <ArrowRight className="size-4" />
                </Link>
              }
            />
            <div className="scroll-x -mx-4 flex gap-4 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6 lg:-mx-10 lg:px-10 xl:mx-0 xl:grid xl:grid-cols-4 xl:overflow-visible xl:px-0">
              {home.data
                ? home.data.nearby.map((c, i) => <RestaurantPostcard key={c.id} card={c} index={i} />)
                : Array.from({ length: 4 }).map((_, i) => <Shimmer key={i} className="h-[244px] w-[232px] shrink-0 rounded-lg xl:w-auto" />)}
            </div>
            {home.data && home.data.nearby.length === 0 && (
              <p className="text-[14px] text-ink-2">Nothing within range yet. Try a wider radius in settings, or pick another neighbourhood.</p>
            )}
          </section>

          {home.data && <ContinueJourney home={home.data} />}
        </>
      )}

      <OsmCredit className="mt-16" />
    </div>
  )
}

function LocationIntro() {
  const picker = useLocationPicker()
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem("pp.locIntro") === "1"
    } catch {
      return false
    }
  })
  const loc = useLocationState()
  if (hidden) return null
  const dismiss = () => {
    setHidden(true)
    try {
      localStorage.setItem("pp.locIntro", "1")
    } catch {
      /* ignore */
    }
  }
  return (
    <motion.section initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="relative mb-8 flex flex-col gap-4 rounded-xl border border-rule bg-ivory p-5 sm:flex-row sm:items-center sm:p-6">
      <div className="grid size-11 shrink-0 place-items-center rounded-full border border-gold/40 text-gold">
        <MapPin className="size-5" />
      </div>
      <div className="min-w-0 flex-1">
        <h2 className="display-sm">Start from where you are</h2>
        <p className="mt-1 text-[14px] text-ink-2">
          With your location, we can rank places by how far you'd walk. We read it once when you tap, round it, and never track you. Until then we're showing downtown Toronto.
        </p>
        {loc.status === "denied" && <p className="mt-1 text-[13px] text-warn">Location is blocked in this browser — pick a neighbourhood instead.</p>}
      </div>
      <div className="flex shrink-0 gap-2">
        <Button
          variant="ink"
          onClick={async () => {
            if (await location.requestDevice()) dismiss()
          }}
        >
          <LocateFixed /> Use my location
        </Button>
        <Button variant="outline" onClick={picker.open}>
          Choose area
        </Button>
      </div>
      <button type="button" onClick={dismiss} className="absolute top-3 right-3 grid size-8 place-items-center rounded-full text-ink-3 hover:bg-paper-2" aria-label="Dismiss">
        <X className="size-4" />
      </button>
    </motion.section>
  )
}

function Coverage({ status, label }: { status?: string; label: string }) {
  if (status !== "updating" && status !== "unavailable") return null
  return (
    <p className="mt-4 flex items-center gap-2 text-[13px] text-ink-2" role="status">
      <span className="relative flex size-2">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-gold opacity-60" />
        <span className="relative inline-flex size-2 rounded-full bg-gold" />
      </span>
      {status === "updating"
        ? `Gathering more restaurants around ${label} from OpenStreetMap — new places will appear in a moment.`
        : "OpenStreetMap isn't responding right now, so you're seeing our hand-picked places only."}
    </p>
  )
}

function PassportSummary() {
  const { data: passport } = usePassport()
  const { data: cat } = useCatalog()
  const recent = [...(passport?.entries ?? [])].sort((a, b) => b.stampedAt.localeCompare(a.stampedAt)).slice(0, 3)
  return (
    <Link to="/passport" className="lift group relative flex flex-col overflow-hidden rounded-lg bg-cover p-6 text-cover-ink">
      <div className="guilloche pointer-events-none absolute inset-0 opacity-50" aria-hidden />
      <div className="relative">
        <div className="label-mono !text-gold">Your passport</div>
        <div className="mt-3 flex items-baseline gap-2">
          <span className="font-display text-[54px] leading-none tabular" style={{ fontVariationSettings: '"SOFT" 80' }}>
            {passport?.stamped ?? 0}
          </span>
          <span className="text-[14px] text-cover-muted">of {passport?.total ?? 90} cuisines</span>
        </div>
        <RegionProgress className="mt-4" track="color-mix(in srgb, var(--cover-ink) 12%, transparent)" />
        <div className="mt-3 text-[13px] text-cover-muted">
          {passport?.stamped ? `${plural(passport.countries, "country", "countries")} · ${passport.regions} of 10 regions` : "Your first stamp is one meal away."}
        </div>
      </div>
      <div className="relative mt-6 flex min-h-[86px] items-center gap-1">
        {recent.length > 0 ? (
          recent.map((e, i) => {
            const t = cat?.bySlug.get(e.slug)
            if (!t) return null
            return (
              <div key={e.slug} className="rounded-full bg-[#f3ede1] p-1" style={{ marginLeft: i ? -18 : 0, zIndex: 3 - i }}>
                <Stamp word={t.stampWord} motif={t.motif} region={t.region} date={e.firstExperiencedOn} rotation={e.rotation} size={78} />
              </div>
            )
          })
        ) : (
          <div className="rounded-full border border-dashed border-cover-ink/25 p-4 text-[12px] text-cover-muted">Empty pages, waiting</div>
        )}
      </div>
      <span className="relative mt-5 inline-flex items-center gap-1 text-[14px] font-medium text-gold">
        Open your passport <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
      </span>
    </Link>
  )
}

function FeaturedCuisine({ featured }: { featured: { tradition: Tradition; restaurants: Home["nearby"] } }) {
  const t = featured.tradition
  const ink = regionInk(t.region)
  return (
    <section className="mt-14">
      <div className="label-mono mb-4">Cuisine of the day</div>
      <div className="visa-page grid overflow-hidden rounded-xl border border-rule xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <div className="relative p-6 sm:p-9">
          <div className="pointer-events-none absolute -top-6 -right-6 opacity-[0.12] lg:opacity-[0.16]">
            <Stamp word={t.stampWord} motif={t.motif} region={t.region} variant="inked" rotation={12} size={240} />
          </div>
          <div className="relative">
            <div className="text-[14px] font-medium" style={{ color: ink }}>
              {t.origin}
            </div>
            <h2 className="display-lg mt-1">{t.name}</h2>
            <p className="mt-4 max-w-[52ch] text-[15.5px] leading-relaxed text-ink-2">{t.intro}</p>
            <div className="label-mono mt-7 mb-3">Classics to look for</div>
            <ol className="space-y-2.5">
              {t.dishes.slice(0, 4).map((d, i) => (
                <li key={d.name} className="flex gap-3">
                  <span className="font-mono text-[12px] text-ink-3 tabular">{String(i + 1).padStart(2, "0")}</span>
                  <span className="min-w-0">
                    <span className="font-medium">{d.name}</span>
                    {d.note && <span className="text-ink-2"> — {d.note}</span>}
                  </span>
                </li>
              ))}
            </ol>
            {t.porkNote && (
              <MarginNote label="If you avoid pork" className="mt-6">
                {t.porkNote}
              </MarginNote>
            )}
            <Link to={`/cuisine/${t.slug}`} className="mt-6 inline-flex items-center gap-1 text-[14px] font-medium" style={{ color: ink }}>
              About {t.name} cooking <ArrowRight className="size-4" />
            </Link>
          </div>
        </div>
        <div className="border-t border-rule bg-ivory/80 px-4 py-3 sm:px-6 xl:border-t-0 xl:border-l">
          <div className="label-mono px-1 pt-3 pb-1">Where to try it nearby</div>
          {featured.restaurants.length > 0 ? (
            featured.restaurants.map((c) => <RestaurantRow key={c.id} card={c} />)
          ) : (
            <p className="px-1 py-6 text-[14px] text-ink-2">No {t.name} restaurants found within range yet.</p>
          )}
        </div>
      </div>
    </section>
  )
}

function ContinueJourney({ home }: { home: Home }) {
  const { data: cat } = useCatalog()
  if (home.savedToTry.length === 0 && home.recentVisits.length === 0) return null
  return (
    <section className="mt-14 grid gap-10 lg:grid-cols-2">
      {home.savedToTry.length > 0 && (
        <div>
          <SectionHeading eyebrow="Saved for later" title="On your list" />
          <div className="surface px-4">
            {home.savedToTry.map((c) => (
              <RestaurantRow key={c.id} card={c} />
            ))}
          </div>
        </div>
      )}
      {home.recentVisits.length > 0 && (
        <div>
          <SectionHeading
            eyebrow="From your journal"
            title="Lately"
            action={
              <Link to="/journal" className="text-[14px] font-medium text-terracotta-deep hover:underline">
                Journal
              </Link>
            }
          />
          <ul className="space-y-3">
            {home.recentVisits.map((v) => {
              const t = cat?.bySlug.get(v.traditionSlug)
              return (
                <li key={v.id}>
                  <Link to={`/journal?entry=${v.id}`} className="lift surface flex items-center gap-4 p-4">
                    {t && <Stamp word={t.stampWord} motif={t.motif} region={t.region} date={v.visitedOn} rotation={-6} size={56} />}
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{v.placeName}</div>
                      <div className="text-[13px] text-ink-2">
                        {t?.name} · {relativeDay(v.visitedOn)}
                      </div>
                    </div>
                    {v.review ? <Stars value={v.review.overall} size={13} /> : <span className="text-[12.5px] text-terracotta-deep">Add a review</span>}
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </section>
  )
}
