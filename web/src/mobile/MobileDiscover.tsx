import { Link } from "react-router"
import { motion } from "motion/react"
import { ArrowRight, ChevronDown, LocateFixed, MapPin } from "lucide-react"
import { ErrorState, OsmCredit, Shimmer, Stars } from "@/components/bits"
import { RegionProgress } from "@/components/layout/RegionProgress"
import { useLocationPicker } from "@/components/LocationPicker"
import { Stamp, regionInk } from "@/components/stamp/Stamp"
import { useStamp } from "@/components/stamp/StampFlow"
import { distance, plural, relativeDay, walkTime } from "@/lib/format"
import { useReducedMotion } from "@/lib/hooks"
import { location, useLocationState } from "@/lib/location"
import { useCatalog, useHome, useMe, usePassport } from "@/lib/queries"
import type { Home, RestaurantCard, Tradition } from "@/lib/types"
import { cn } from "@/lib/utils"
import { RailCard, ThumbRow, useSaveToggle } from "./cards"
import { PhotoCredit, PhotoFrame, SectionTitle, useCuisinePhoto } from "./kit"

function partOfDay(now = new Date()) {
  const h = now.getHours()
  if (h < 5) return { hello: "Late night", when: "Tonight's" }
  if (h < 12) return { hello: "Good morning", when: "Today's" }
  if (h < 17) return { hello: "Good afternoon", when: "This afternoon's" }
  return { hello: "Good evening", when: "Tonight's" }
}

/**
 * Discover on a phone reads top to bottom like a magazine's opening spread: a greeting, one
 * cuisine worth crossing town for, your progress, what's around you, and the next stamp.
 */
export function MobileDiscover() {
  const { data: me } = useMe()
  const radius = me?.preferences.radiusKm ?? 5
  const home = useHome(radius)
  const day = partOfDay()
  const name = home.data?.greeting ?? (me && !me.isGuest ? me.displayName.split(" ")[0] : null)

  return (
    <div className="mx-auto max-w-2xl">
      <header className="px-4 pb-6" style={{ paddingTop: "calc(env(safe-area-inset-top) + 22px)" }}>
        <div className="label-mono">
          {day.hello}
          {name ? `, ${name}` : ""}
        </div>
        <h1 className="mt-2 font-display text-[clamp(2.1rem,9.5vw,2.75rem)] leading-[1.02] tracking-[-0.025em]" style={{ fontVariationSettings: '"SOFT" 80, "WONK" 1', fontWeight: 380 }}>
          Hungry for something <span className="display-italic text-terracotta">new?</span>
        </h1>
        <WhereLine coverage={home.data?.coverage.status} />
      </header>

      {home.isError && !home.data ? (
        <ErrorState message={(home.error as Error).message} onRetry={() => home.refetch()} />
      ) : (
        <>
          {home.data?.featured ? (
            <Featured featured={home.data.featured} when={day.when} radius={radius} />
          ) : home.data ? null : (
            <div className="px-4">
              <Shimmer className="aspect-[4/5] max-h-[520px] w-full rounded-[22px]" />
            </div>
          )}

          <Journey />

          <section className="mt-11" aria-labelledby="nearby">
            <SectionTitle
              eyebrow={`Within ${radius} km`}
              title={<span id="nearby">Worth the walk</span>}
              action={
                <Link to="/explore" className="press inline-flex h-11 items-center gap-1 text-[14px] font-medium text-terracotta-deep">
                  See all <ArrowRight className="size-4" />
                </Link>
              }
            />
            <div className="scroll-x flex snap-x snap-mandatory scroll-px-4 gap-3.5 overflow-x-auto px-4 pb-1">
              {home.data
                ? home.data.nearby.slice(0, 10).map((c, i) => <RailCard key={c.id} card={c} eager={i < 2} />)
                : Array.from({ length: 3 }).map((_, i) => <Shimmer key={i} className="aspect-[4/4.6] w-[min(68vw,264px)] shrink-0 rounded-[14px]" />)}
              <div className="w-1 shrink-0" aria-hidden />
            </div>
            {home.data && home.data.nearby.length === 0 && <p className="px-4 text-[14px] text-ink-2">Nothing within {radius} km yet. Try a wider radius in Profile, or another neighbourhood.</p>}
          </section>

          {home.data?.nextUp && <NextStamp card={home.data.nextUp} />}
          {home.data && <OnYourList home={home.data} />}
          {home.data && home.data.recentVisits.length > 0 && <Lately home={home.data} />}
        </>
      )}

      <OsmCredit className="mt-12 px-4" />
    </div>
  )
}

function WhereLine({ coverage }: { coverage?: string }) {
  const loc = useLocationState()
  const picker = useLocationPicker()
  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-center gap-x-1 gap-y-1 text-[14px]">
        <button type="button" onClick={picker.open} className="press -ml-1 inline-flex h-10 max-w-full items-center gap-1.5 rounded-full px-1 text-ink" aria-label={`Discovering around ${loc.label}. Change location`}>
          <MapPin className="size-4 shrink-0 text-terracotta" />
          <span className="truncate font-medium">{loc.label}</span>
          <span className="text-ink-3">· {loc.source === "device" ? "Near you" : loc.source === "home" ? "Home" : loc.source === "default" ? (loc.detail?.startsWith("Rough guess") ? "Rough guess" : "Default") : "Chosen"}</span>
          <ChevronDown className="size-4 shrink-0 text-ink-3" />
        </button>
        {loc.source === "default" && (
          <button
            type="button"
            onClick={() => location.requestDevice()}
            disabled={loc.status === "locating"}
            className="press inline-flex h-10 items-center gap-1.5 rounded-full px-2 text-[13.5px] font-medium text-terracotta-deep"
          >
            <LocateFixed className="size-4" />
            {loc.status === "locating" ? "Finding you…" : "Use my location"}
          </button>
        )}
      </div>
      {loc.status === "denied" && <p className="text-[12.5px] text-warn">Location is blocked in this browser — tap the place above to choose a neighbourhood.</p>}
      {loc.status === "unavailable" && <p className="text-[12.5px] text-warn">We couldn't get a location from this device — tap the place above to choose one.</p>}
      {coverage === "updating" && (
        <p className="mt-1 flex items-center gap-2 text-[12.5px] text-ink-2" role="status">
          <span className="relative flex size-2">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-gold opacity-60" />
            <span className="relative inline-flex size-2 rounded-full bg-gold" />
          </span>
          Gathering more places nearby from OpenStreetMap…
        </p>
      )}
      {coverage === "unavailable" && <p className="mt-1 text-[12.5px] text-ink-2">OpenStreetMap isn't responding, so you're seeing hand-picked places only.</p>}
    </div>
  )
}

/** The signature card: one cuisine, photographed edge to edge, with where to try it. */
function Featured({ featured, when, radius }: { featured: NonNullable<Home["featured"]>; when: string; radius: number }) {
  const t = featured.tradition
  const { photo } = useCuisinePhoto(t.slug)
  const reduced = useReducedMotion()
  const nearest = [...featured.restaurants].sort((a, b) => (a.distanceKm ?? 99) - (b.distanceKm ?? 99))[0]
  const place = t.origin.split(",")[0]
  const firstSentence = t.intro.match(/^.+?[.!?](\s|$)/)?.[0]?.trim() ?? t.intro
  return (
    <section aria-labelledby="featured" className="px-4">
      <div className="label-mono mb-2.5 !text-gold">{when} discovery</div>
      <motion.div initial={reduced ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: [0.2, 0.8, 0.2, 1] }}>
        <PhotoFrame photo={photo} tradition={t} width={960} eager className="aspect-[4/5] max-h-[540px] w-full rounded-[22px]">
          <div className="scrim-b absolute inset-0" aria-hidden />
          <div className="absolute inset-x-0 bottom-0 p-5 text-[#f6f1e6]">
            <div className="font-mono text-[11px] font-medium tracking-[0.14em] text-[#e6cf95] uppercase">{t.origin}</div>
            <h2 id="featured" className="mt-1.5 font-display text-[#f6f1e6] text-[clamp(2rem,9vw,2.6rem)] leading-[1.02] tracking-[-0.02em]" style={{ fontVariationSettings: '"SOFT" 90, "WONK" 1', fontWeight: 380 }}>
              A taste of <span className="italic">{place}</span>
            </h2>
            <p className="mt-2.5 line-clamp-3 max-w-[38ch] text-[14.5px] leading-snug text-[#f6f1e6]/85">{firstSentence}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link to={`/explore?cuisine=${t.slug}`} className="press inline-flex h-11 items-center gap-1.5 rounded-full bg-[#f6f1e6] px-4.5 text-[14.5px] font-medium text-[#152034]">
                {featured.restaurants.length ? `${featured.restaurants.length} place${featured.restaurants.length > 1 ? "s" : ""} nearby` : "Find it nearby"} <ArrowRight className="size-4" />
              </Link>
              <Link to={`/cuisine/${t.slug}`} className="press inline-flex h-11 items-center rounded-full border border-[#f6f1e6]/40 px-4 text-[14.5px] text-[#f6f1e6]">
                The cuisine
              </Link>
            </div>
          </div>
        </PhotoFrame>
      </motion.div>
      {nearest ? <NearestRow card={nearest} /> : <p className="mt-3 text-[13.5px] text-ink-2">No {t.name} places within {radius} km yet.</p>}
      <PhotoCredit photo={photo} className="mt-2" />
    </section>
  )
}

function NearestRow({ card }: { card: RestaurantCard }) {
  const { saved, flip } = useSaveToggle(card)
  const walk = walkTime(card.distanceKm)
  return (
    <div className="mt-3 flex items-center gap-3 border-b border-rule pb-3">
      <Link to={`/r/${card.id}`} className="press min-w-0 flex-1">
        <div className="label-mono">Closest</div>
        <div className="truncate font-display text-[18px]">{card.name}</div>
        <div className="truncate text-[12.5px] text-ink-2">{[walk ?? distance(card.distanceKm), card.neighbourhood, card.editorialOrder ? `Order: ${card.editorialOrder}` : null].filter(Boolean).join(" · ")}</div>
      </Link>
      <button
        type="button"
        onClick={flip}
        aria-pressed={saved}
        className={cn("press h-10 shrink-0 rounded-full border px-4 text-[13.5px] font-medium", saved ? "border-gold/60 text-gold" : "border-rule-strong text-ink")}
      >
        {saved ? "Saved" : "Save"}
      </button>
    </div>
  )
}

/** A strip of the passport: recent stamps, then the empty slots waiting for the next ones. */
function Journey() {
  const { data: passport } = usePassport()
  const { data: cat } = useCatalog()
  const stamped = [...(passport?.entries ?? [])].sort((a, b) => b.stampedAt.localeCompare(a.stampedAt))
  const waiting = cat ? cat.traditions.filter((t) => !t.parent && !passport?.entries.some((e) => e.slug === t.slug)).slice(0, Math.max(3, 7 - stamped.length)) : []
  return (
    <section className="mt-10 px-4" aria-labelledby="journey">
      <Link to="/passport" className="press visa-page block overflow-hidden rounded-[18px] border border-rule">
        <div className="flex items-end justify-between gap-3 px-4 pt-4">
          <div>
            <div id="journey" className="label-mono">
              Your culinary journey
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="font-display text-[34px] leading-none tabular" style={{ fontVariationSettings: '"SOFT" 80' }}>
                {passport?.stamped ?? "–"}
              </span>
              <span className="text-[14px] text-ink-2">of {passport?.total ?? cat?.traditions.length ?? 90} traditions</span>
            </div>
          </div>
          <span className="inline-flex h-9 items-center gap-1 text-[13.5px] font-medium text-terracotta-deep">
            Passport <ArrowRight className="size-4" />
          </span>
        </div>
        <div className="scroll-x mt-3 flex items-center gap-1 overflow-x-auto px-3 pb-3" aria-hidden>
          {stamped.slice(0, 8).map((e, i) => {
            const t = cat?.bySlug.get(e.slug)
            return t ? <Stamp key={e.slug} word={t.stampWord} motif={t.motif} region={t.region} date={e.firstExperiencedOn} rotation={e.rotation} size={70} style={{ marginLeft: i ? -10 : 0 }} /> : null
          })}
          {waiting.map((t: Tradition) => (
            <Stamp key={t.slug} word={t.stampWord} motif={t.motif} region={t.region} variant="blank" size={62} className="opacity-70" />
          ))}
        </div>
        <div className="border-t border-rule/70 px-4 py-3">
          <RegionProgress />
          <div className="mt-2 text-[12.5px] text-ink-2">
            {passport?.stamped ? `${plural(passport.countries, "country", "countries")} · ${passport.regions} of 10 regions` : "Your first stamp is one meal away."}
          </div>
        </div>
      </Link>
    </section>
  )
}

function NextStamp({ card }: { card: RestaurantCard }) {
  const { data: cat } = useCatalog()
  const stamp = useStamp()
  const tag = card.cuisines.find((c) => !card.stampedSlugs.includes(c.slug)) ?? card.cuisines[0]
  const t = tag ? cat?.bySlug.get(tag.slug) : undefined
  if (!t) return null
  const ink = regionInk(t.region)
  return (
    <section className="mt-12 px-4" aria-labelledby="next">
      <div className="label-mono mb-3 text-terracotta">Your next stamp</div>
      <div className="relative">
        <div className="absolute top-1 -right-1 rotate-[8deg]" aria-hidden>
          <Stamp word={t.stampWord} motif={t.motif} region={t.region} variant="blank" size={104} />
        </div>
        <div className="pr-[100px]">
          <h2 id="next" className="font-display text-[30px] leading-[1.05] tracking-[-0.02em]" style={{ color: ink, fontVariationSettings: '"SOFT" 80, "WONK" 1' }}>
            {t.name}
          </h2>
          <p className="mt-1 text-[14px] text-ink-2">at {card.name}</p>
        </div>
        {card.reasons.length > 0 && (
          <ul className="mt-4 space-y-1.5 text-[14px] text-ink-2" aria-label="Why we suggest it">
            {card.reasons.slice(0, 3).map((r) => (
              <li key={r} className="flex gap-2.5">
                <span className="mt-[9px] size-1 shrink-0 rounded-full bg-gold" aria-hidden />
                {r}
              </li>
            ))}
          </ul>
        )}
        {card.editorialOrder && (
          <p className="mt-3 text-[14px]">
            <span className="label-mono mr-2">Order</span>
            {card.editorialOrder}
          </p>
        )}
        <div className="mt-5 flex gap-2.5">
          <Link to={`/r/${card.id}`} className="press inline-flex h-12 flex-1 items-center justify-center rounded-full bg-terracotta text-[15px] font-medium text-primary-foreground">
            See the place
          </Link>
          <button type="button" onClick={() => stamp.open({ restaurant: card })} className="press inline-flex h-12 flex-1 items-center justify-center rounded-full border border-rule-strong text-[15px] font-medium">
            I ate here
          </button>
        </div>
      </div>
    </section>
  )
}

function OnYourList({ home }: { home: Home }) {
  if (home.savedToTry.length === 0) return null
  return (
    <section className="mt-12" aria-labelledby="saved">
      <SectionTitle eyebrow="Saved for later" title={<span id="saved">On your list</span>} />
      <div className="divide-y divide-rule px-4">
        {home.savedToTry.slice(0, 4).map((c) => (
          <ThumbRow key={c.id} card={c} />
        ))}
      </div>
    </section>
  )
}

function Lately({ home }: { home: Home }) {
  const { data: cat } = useCatalog()
  return (
    <section className="mt-12" aria-labelledby="lately">
      <SectionTitle
        eyebrow="From your journal"
        title={<span id="lately">Lately</span>}
        action={
          <Link to="/journal" className="press inline-flex h-11 items-center gap-1 text-[14px] font-medium text-terracotta-deep">
            Journal <ArrowRight className="size-4" />
          </Link>
        }
      />
      <div className="scroll-x flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-1">
        {home.recentVisits.map((v, i) => {
          const t = cat?.bySlug.get(v.traditionSlug)
          return (
            <Link key={v.id} to={`/journal?entry=${v.id}`} className="press visa-page relative flex w-[200px] shrink-0 snap-start flex-col rounded-2xl border border-rule p-4">
              {t && <Stamp word={t.stampWord} motif={t.motif} region={t.region} date={v.visitedOn} rotation={i % 2 ? 6 : -6} size={64} />}
              <div className="mt-3 line-clamp-2 font-display text-[17px] leading-tight">{v.placeName}</div>
              <div className="mt-1 text-[12.5px] text-ink-2">{relativeDay(v.visitedOn)}</div>
              {v.review ? <Stars value={v.review.overall} size={12} className="mt-2" /> : <span className="mt-2 text-[12.5px] text-terracotta-deep">Add your thoughts</span>}
            </Link>
          )
        })}
        <div className="w-1 shrink-0" aria-hidden />
      </div>
    </section>
  )
}
