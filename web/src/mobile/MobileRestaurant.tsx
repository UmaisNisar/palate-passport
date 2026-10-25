import { useState } from "react"
import { Link, useParams } from "react-router"
import { Bookmark, BookmarkCheck, ChevronLeft, ExternalLink, Globe, Navigation, Phone, Share, ShieldCheck, Sparkles, Star, Users } from "lucide-react"
import { toast } from "sonner"
import { EmptyState, ErrorState, MarginNote, OpenBadge, Shimmer, Stars } from "@/components/bits"
import { LazyMap as MapView } from "@/components/LazyMap"
import { Stamp, regionInk } from "@/components/stamp/Stamp"
import { useStamp } from "@/components/stamp/StampFlow"
import { Button } from "@/components/ui/button"
import { ApiError } from "@/lib/api"
import { directionsUrl, distance, formatDay, price, walkTime } from "@/lib/format"
import { haptic } from "@/lib/hooks"
import { useCatalog, usePassport, useRestaurant } from "@/lib/queries"
import type { RestaurantDetail, Visit } from "@/lib/types"
import { cn } from "@/lib/utils"
import { useSaveToggle } from "./cards"
import { ActionBar, BarSpacer, FloatButton, PhotoCredit, PhotoFrame, useBack, useCuisinePhoto } from "./kit"
import { ReviewScreen } from "./ReviewFlow"

export function MobileRestaurant() {
  const { id } = useParams()
  const back = useBack("/explore")
  const q = useRestaurant(id)

  if (q.isLoading)
    return (
      <div>
        <Shimmer className="h-[min(50svh,420px)] w-full rounded-none" />
        <div className="space-y-3 px-5 pt-5">
          <Shimmer className="h-4 w-28" />
          <Shimmer className="h-9 w-3/4" />
          <Shimmer className="h-4 w-1/2" />
        </div>
      </div>
    )
  if (q.isError || !q.data)
    return (
      <div className="pt-[calc(env(safe-area-inset-top)+8px)]">
        <div className="px-3">
          <button type="button" onClick={back} className="press grid size-11 place-items-center rounded-full" aria-label="Back">
            <ChevronLeft className="size-6" />
          </button>
        </div>
        {(q.error as ApiError)?.status === 404 ? (
          <EmptyState
            title="We couldn't find that restaurant"
            body="It may have been removed from OpenStreetMap."
            action={
              <Button asChild variant="outline">
                <Link to="/explore">Back to Explore</Link>
              </Button>
            }
          />
        ) : (
          <ErrorState message={(q.error as Error)?.message} onRetry={() => q.refetch()} />
        )}
      </div>
    )
  return <Detail d={q.data} back={back} />
}

function Detail({ d, back }: { d: RestaurantDetail; back: () => void }) {
  const c = d.card
  const { data: cat } = useCatalog()
  const { data: passport } = usePassport()
  const stamp = useStamp()
  const { saved, flip } = useSaveToggle(c)
  const primary = c.cuisines[0] ? cat?.bySlug.get(c.cuisines[0].slug) : undefined
  const entry = primary ? passport?.entries.find((e) => e.slug === primary.slug) : undefined
  const { photo } = useCuisinePhoto(primary?.slug, c.id)
  const own = d.myVisits.flatMap((v) => v.photos.map((p) => ({ ...p, visitedOn: v.visitedOn })))[0]
  const walk = walkTime(c.distanceKm)
  const classics = c.cuisines.flatMap((tag) => cat?.bySlug.get(tag.slug)?.dishes.slice(0, 3).map((dish) => ({ ...dish, tradition: tag.name })) ?? [])
  const [reviewing, setReviewing] = useState<Visit | null>(null)
  const share = async () => {
    try {
      await navigator.share({ title: c.name, text: [c.cuisines[0]?.name, c.neighbourhood].filter(Boolean).join(" · "), url: location.href })
    } catch {
      /* dismissed */
    }
  }
  const canShare = typeof navigator !== "undefined" && "share" in navigator

  return (
    <article className="mx-auto max-w-2xl">
      <div className="relative">
        {own ? (
          <div className="relative h-[min(50svh,420px)] w-full overflow-hidden bg-paper-2">
            <img src={`/api/photos/${own.id}`} alt={`Your photo from ${formatDay(own.visitedOn)}`} className="absolute inset-0 size-full object-cover" />
            <div className="scrim-t absolute inset-0" aria-hidden />
          </div>
        ) : (
          <PhotoFrame photo={photo} tradition={primary} width={960} eager className="h-[min(50svh,420px)] w-full">
            <div className="scrim-t absolute inset-0" aria-hidden />
          </PhotoFrame>
        )}
        <div className="absolute inset-x-0 top-0 flex items-center justify-between px-3" style={{ paddingTop: "calc(env(safe-area-inset-top) + 8px)" }}>
          <FloatButton onClick={back} label="Back">
            <ChevronLeft className="size-6" strokeWidth={1.8} />
          </FloatButton>
          <div className="flex gap-2">
            {canShare && (
              <FloatButton onClick={share} label="Share">
                <Share className="size-[18px]" />
              </FloatButton>
            )}
            <FloatButton onClick={() => flip()} label={saved ? `Remove ${c.name} from saved` : `Save ${c.name}`} pressed={saved} className={saved ? "!bg-gold !text-[#1b1406]" : undefined}>
              {saved ? <BookmarkCheck className="size-[18px] fill-current" /> : <Bookmark className="size-[18px]" />}
            </FloatButton>
          </div>
        </div>
        {primary && (
          <div className="absolute right-4 -bottom-9" aria-hidden>
            <span className="block rounded-full bg-paper p-1">
              <Stamp word={primary.stampWord} motif={primary.motif} region={primary.region} variant={entry ? "inked" : "blank"} date={entry?.firstExperiencedOn} rotation={entry?.rotation ?? -6} size={84} />
            </span>
          </div>
        )}
      </div>

      <div className="px-5 pt-2.5">
        {own ? (
          <p className="pr-24 text-[11px] text-ink-3">Your photo, {formatDay(own.visitedOn)} · private to you.</p>
        ) : (
          <PhotoCredit photo={photo} note={primary ? `Illustrates ${primary.name} cooking, not this restaurant:` : undefined} className="pr-24" />
        )}

        <header className="mt-5">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            {c.cuisines.map((t) => (
              <Link key={t.slug} to={`/cuisine/${t.slug}`} className="font-mono text-[11px] font-medium tracking-[0.12em] uppercase" style={{ color: regionInk(t.region) }}>
                {t.name}
                {c.stampedSlugs.includes(t.slug) && " ✓"}
              </Link>
            ))}
            {c.source === "curated" && (
              <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium tracking-[0.12em] text-gold uppercase">
                <Sparkles className="size-3" /> Editor's pick
              </span>
            )}
          </div>
          <h1 className="mt-1.5 font-display text-[clamp(2rem,9vw,2.6rem)] leading-[1.02] tracking-[-0.02em]" style={{ fontVariationSettings: '"SOFT" 80, "WONK" 1', fontWeight: 400 }}>
            {c.name}
          </h1>
          <p className="mt-2 text-[14px] text-ink-2">{[c.neighbourhood ?? c.city, walk ?? distance(c.distanceKm), price(c.price)].filter(Boolean).join(" · ")}</p>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
            <OpenBadge card={c} className="text-[13.5px]" />
            {c.community && (
              <span className="inline-flex items-center gap-1 text-[13.5px] text-gold">
                <Star className="size-3.5 fill-current" /> {c.community.average}
                <span className="text-ink-3">· {c.community.count} member review{c.community.count > 1 ? "s" : ""}</span>
              </span>
            )}
          </div>
        </header>

        {(d.phone || d.website) && (
          <div className="mt-5 flex gap-2">
            {d.phone && (
              <a href={`tel:${d.phone}`} className="press inline-flex h-11 items-center gap-2 rounded-full border border-rule-strong px-4 text-[14px]">
                <Phone className="size-4 text-ink-3" /> Call
              </a>
            )}
            {d.website && (
              <a href={d.website} target="_blank" rel="noreferrer" className="press inline-flex h-11 min-w-0 items-center gap-2 rounded-full border border-rule-strong px-4 text-[14px]">
                <Globe className="size-4 shrink-0 text-ink-3" /> <span className="truncate">Website</span>
              </a>
            )}
          </div>
        )}
      </div>

      <section className="mt-9 px-5" aria-labelledby="order">
        <h2 id="order" className="label-mono mb-3">
          What to order
        </h2>
        {c.editorialOrder && (
          <div className="border-l-2 border-gold py-1 pl-4">
            <div className="flex items-center gap-1.5 text-[12px] font-medium text-gold">
              <ShieldCheck className="size-3.5" /> Editor's order · checked {c.checkedOn ? formatDay(c.checkedOn) : "recently"}
            </div>
            <p className="mt-1 font-display text-[21px] leading-snug">{c.editorialOrder}</p>
            {c.editorialNote &&
              (c.porkCaution ? (
                <MarginNote label="Pork caution" className="mt-3">
                  {c.editorialNote}
                </MarginNote>
              ) : (
                <p className="mt-1.5 text-[14px] text-ink-2">{c.editorialNote}</p>
              ))}
          </div>
        )}
        {d.memberDishes.length > 0 && (
          <div className="mt-6">
            <div className="mb-2 flex items-center gap-1.5 text-[12.5px] font-medium text-ink-2">
              <Users className="size-3.5" /> Ordered by members
            </div>
            <ul className="flex flex-wrap gap-2">
              {d.memberDishes.map((m) => (
                <li key={m.name} className="rounded-full border border-rule-strong px-3.5 py-1.5 text-[14px]">
                  {m.name} <span className="text-ink-3">×{m.count}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {classics.length > 0 && (
          <div className="mt-6">
            <div className="text-[12.5px] font-medium text-ink-2">Classics of the cuisine</div>
            <p className="text-[12.5px] text-ink-3">Not confirmed on this menu — ask what they make.</p>
            <ul className="mt-2.5 divide-y divide-rule border-y border-rule">
              {classics.slice(0, 6).map((dish) => (
                <li key={`${dish.tradition}-${dish.name}`} className="py-2.5 text-[14.5px]">
                  <span className="font-medium">{dish.name}</span>
                  {dish.note && <span className="text-ink-2"> — {dish.note}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {d.myVisits.length > 0 && (
        <section className="mt-10 px-5" aria-labelledby="mine">
          <h2 id="mine" className="label-mono mb-3">
            Your visits
          </h2>
          <ul className="divide-y divide-rule border-y border-rule">
            {d.myVisits.map((v) => {
              const t = cat?.bySlug.get(v.traditionSlug)
              return (
                <li key={v.id} className="flex items-center gap-3 py-3">
                  <Link to={`/journal?entry=${v.id}`} className="press flex min-w-0 flex-1 items-center gap-3">
                    {t && <Stamp word={t.stampWord} motif={t.motif} region={t.region} date={v.visitedOn} rotation={-5} size={50} />}
                    <div className="min-w-0">
                      <div className="font-medium">{formatDay(v.visitedOn)}</div>
                      <div className="truncate text-[13px] text-ink-2">{v.dishes.join(", ") || "No dishes noted"}</div>
                    </div>
                  </Link>
                  {v.review ? (
                    <Stars value={v.review.overall} size={13} />
                  ) : (
                    <button type="button" onClick={() => setReviewing(v)} className="press h-10 shrink-0 rounded-full border border-rule-strong px-3.5 text-[13px] font-medium text-terracotta-deep">
                      Review
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      )}

      <section className="mt-10 px-5" aria-labelledby="community">
        <div className="mb-3 flex items-baseline justify-between gap-4">
          <h2 id="community" className="label-mono">
            From other travellers
          </h2>
          {c.community && <Stars value={c.community.average} size={12} />}
        </div>
        {d.communityReviews.length === 0 ? (
          <p className="text-[14px] text-ink-2">No public reviews yet. Reviews are private unless their author chooses to share them.</p>
        ) : (
          <ul className="space-y-5">
            {d.communityReviews.map((r, i) => (
              <li key={i}>
                <div className="flex items-center justify-between gap-3">
                  <span className="font-medium">{r.author}</span>
                  <Stars value={r.overall} size={12} />
                </div>
                <div className="text-[12.5px] text-ink-3">{formatDay(r.visitedOn)}</div>
                {r.notes && <p className="mt-1.5 font-display text-[16px] leading-relaxed italic">“{r.notes}”</p>}
                {r.orderAgain && <p className="mt-1 text-[13.5px] text-ink-2">Would order again: {r.orderAgain}</p>}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-[12px] text-ink-3">Ratings come only from members' public reviews. OpenStreetMap publishes none, and none are invented.</p>
      </section>

      <section className="mt-10 px-5" aria-labelledby="where">
        <h2 id="where" className="label-mono mb-3">
          Where
        </h2>
        <a href={directionsUrl(c.lat, c.lng, c.name)} target="_blank" rel="noreferrer" className="press block overflow-hidden rounded-2xl border border-rule" aria-label={`Directions to ${c.name}`}>
          <MapView items={[c]} center={{ lat: c.lat, lng: c.lng }} interactive={false} className="pointer-events-none h-[168px] w-full" />
          <div className="flex items-center gap-3 bg-ivory px-4 py-3">
            <div className="min-w-0 flex-1 text-[14px]">
              <div className="truncate">{c.address ?? c.neighbourhood ?? "On the map"}</div>
              {c.distanceKm != null && <div className="text-[12.5px] text-ink-3">{[distance(c.distanceKm), walk].filter(Boolean).join(" · ")}</div>}
            </div>
            <span className="inline-flex items-center gap-1 text-[13.5px] font-medium text-terracotta-deep">
              <Navigation className="size-4" /> Directions
            </span>
          </div>
        </a>
        {d.openingHours && <p className="mt-3 font-mono text-[12px] break-words text-ink-3">Hours as listed: {d.openingHours}</p>}
        {c.halal && (
          <MarginNote label="Listed halal" className="mt-4">
            Marked halal by its source. Ask if you need certification.
          </MarginNote>
        )}
        {(c.vegetarian || c.vegan) && <p className="mt-3 text-[13.5px] text-ink-2">{c.vegan ? "Vegan options listed" : "Vegetarian options listed"}</p>}
      </section>

      {primary && (
        <Link to={`/cuisine/${primary.slug}`} className="press mx-5 mt-8 flex items-center gap-4 border-y border-rule py-4">
          <PhotoFrame photo={photo} tradition={primary} width={330} className="size-16 shrink-0 rounded-xl" />
          <div className="min-w-0">
            <div className="label-mono" style={{ color: regionInk(primary.region) }}>
              About the cuisine
            </div>
            <div className="font-display text-[19px]">{primary.name}</div>
            <p className="line-clamp-1 text-[13px] text-ink-2">{primary.intro}</p>
          </div>
        </Link>
      )}

      <p className="mt-6 px-5 text-[12px] text-ink-3">
        {c.source === "curated" ? "Hand-checked listing" : "Listing from OpenStreetMap"}
        {d.osmId && (
          <>
            {" · "}
            <a className="link-ink inline-flex items-center gap-0.5" href={`https://www.openstreetmap.org/${d.osmId}`} target="_blank" rel="noreferrer">
              View or fix on OpenStreetMap <ExternalLink className="size-3" />
            </a>
          </>
        )}
        . Hours and menus change — check before a long trip.
      </p>

      <BarSpacer />
      <ActionBar>
        <a
          href={directionsUrl(c.lat, c.lng, c.name)}
          target="_blank"
          rel="noreferrer"
          className="press grid size-12 shrink-0 place-items-center rounded-full border border-rule-strong"
          aria-label="Directions"
        >
          <Navigation className="size-[19px]" />
        </a>
        <button
          type="button"
          onClick={() => {
            flip()
            if (!saved) toast("Saved for later")
          }}
          aria-pressed={saved}
          aria-label={saved ? "Remove from saved" : "Save for later"}
          className={cn("press grid size-12 shrink-0 place-items-center rounded-full border", saved ? "border-gold/60 text-gold" : "border-rule-strong")}
        >
          {saved ? <BookmarkCheck className="size-[19px] fill-gold/25" /> : <Bookmark className="size-[19px]" />}
        </button>
        <Button
          size="lg"
          className="h-12 flex-1"
          onClick={() => {
            haptic(6)
            stamp.open({ restaurant: c })
          }}
        >
          {entry ? "Log another visit" : "I ate here — stamp it"}
        </Button>
      </ActionBar>

      {reviewing && <ReviewScreen visit={reviewing} suggestions={c.editorialOrder ? [c.editorialOrder] : []} onClose={() => setReviewing(null)} />}
    </article>
  )
}
