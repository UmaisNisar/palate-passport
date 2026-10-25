import { lazy } from "react"
import { Link, useNavigate, useParams } from "react-router"
import { ArrowLeft, Clock, ExternalLink, Globe, MapPin, Navigation, Phone, ShieldCheck, Sparkles, Users } from "lucide-react"
import { CuisineChip, EmptyState, ErrorState, MarginNote, OpenBadge, Shimmer, Stars } from "@/components/bits"
import { LazyMap as MapView } from "@/components/LazyMap"
import { SaveButton } from "@/components/restaurant/cards"
import { Stamp, regionInk } from "@/components/stamp/Stamp"
import { useStamp } from "@/components/stamp/StampFlow"
import { Button } from "@/components/ui/button"
import { ApiError } from "@/lib/api"
import { directionsUrl, distance, formatDay, price, walkTime } from "@/lib/format"
import { useIsDesktop } from "@/lib/hooks"
import { useCatalog, usePassport, useRestaurant } from "@/lib/queries"
import type { RestaurantDetail } from "@/lib/types"

const MobileRestaurant = lazy(() => import("@/mobile/MobileRestaurant").then((m) => ({ default: m.MobileRestaurant })))

export function RestaurantPage() {
  return useIsDesktop() ? <DesktopRestaurant /> : <MobileRestaurant />
}

function DesktopRestaurant() {
  const { id } = useParams()
  const navigate = useNavigate()
  const q = useRestaurant(id)

  return (
    <div className="mx-auto max-w-[1160px] px-4 pt-5 sm:px-6 lg:px-10 lg:pt-10">
      <button type="button" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate("/explore"))} className="mb-5 inline-flex items-center gap-1.5 text-[13.5px] text-ink-2 hover:text-ink">
        <ArrowLeft className="size-4" /> Back
      </button>
      {q.isLoading ? (
        <div className="space-y-4">
          <Shimmer className="h-6 w-40" />
          <Shimmer className="h-12 w-2/3" />
          <Shimmer className="h-[260px] w-full rounded-xl" />
        </div>
      ) : q.isError ? (
        (q.error as ApiError).status === 404 ? (
          <EmptyState title="We couldn't find that restaurant" body="It may have been removed from OpenStreetMap." action={<Button asChild variant="outline"><Link to="/explore">Back to Explore</Link></Button>} />
        ) : (
          <ErrorState message={(q.error as Error).message} onRetry={() => q.refetch()} />
        )
      ) : q.data ? (
        <Detail d={q.data} />
      ) : null}
    </div>
  )
}

function Detail({ d }: { d: RestaurantDetail }) {
  const c = d.card
  const { data: cat } = useCatalog()
  const { data: passport } = usePassport()
  const stamp = useStamp()
  const primary = c.cuisines[0] ? cat?.bySlug.get(c.cuisines[0].slug) : undefined
  const entry = primary ? passport?.entries.find((e) => e.slug === primary.slug) : undefined
  const walk = walkTime(c.distanceKm)
  const editorDishes = c.editorialOrder ? [c.editorialOrder] : []
  const classics = c.cuisines.flatMap((tag) => cat?.bySlug.get(tag.slug)?.dishes.slice(0, 4).map((dish) => ({ ...dish, tradition: tag.name })) ?? [])

  return (
    <article className="pb-24 lg:pb-8">
      <header className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
        <div className="min-w-0">
          <div className="mb-3 flex flex-wrap gap-1.5">
            {c.cuisines.map((t) => (
              <Link key={t.slug} to={`/cuisine/${t.slug}`}>
                <CuisineChip tag={t} stamped={c.stampedSlugs.includes(t.slug)} />
              </Link>
            ))}
            {c.source === "curated" && (
              <span className="inline-flex h-6 items-center gap-1 rounded-full border border-gold/50 px-2.5 text-[12px] font-medium text-gold">
                <Sparkles className="size-3" /> Editor's pick
              </span>
            )}
          </div>
          <h1 className="display-xl">{c.name}</h1>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[14px] text-ink-2">
            {c.address && (
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="size-4 text-ink-3" />
                {c.address}
                {c.neighbourhood ? `, ${c.neighbourhood}` : ""}
              </span>
            )}
            {c.distanceKm != null && <span>{[distance(c.distanceKm), walk].filter(Boolean).join(" · ")}</span>}
            {price(c.price) && <span>{price(c.price)}</span>}
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            <Button size="lg" onClick={() => stamp.open({ restaurant: c })} className="hidden lg:inline-flex">
              {entry ? "Log another visit" : "I ate here — stamp it"}
            </Button>
            <SaveButton card={c} variant="full" />
            <Button variant="outline" asChild>
              <a href={directionsUrl(c.lat, c.lng, c.name)} target="_blank" rel="noreferrer">
                <Navigation /> Directions
              </a>
            </Button>
          </div>
        </div>
        {primary && (
          <div className="hidden lg:block">
            <Stamp
              word={primary.stampWord}
              motif={primary.motif}
              region={primary.region}
              variant={entry ? "inked" : "blank"}
              date={entry?.firstExperiencedOn}
              rotation={entry?.rotation}
              size={170}
              title={entry ? `${primary.name} stamped ${formatDay(entry.firstExperiencedOn)}` : `${primary.name} not yet stamped`}
            />
          </div>
        )}
      </header>

      <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-10">
          <section aria-labelledby="order">
            <h2 id="order" className="display-md mb-4">What to order</h2>
            <div className="space-y-3">
              {editorDishes.length > 0 && (
                <div className="rounded-xl border border-rule border-l-2 border-l-gold bg-ivory p-5">
                  <div className="mb-2 flex items-center gap-2 text-[12.5px] font-medium text-gold">
                    <ShieldCheck className="size-4" /> Editor's order · checked {c.checkedOn ? formatDay(c.checkedOn) : "recently"}
                  </div>
                  <p className="text-[17px] font-medium">{c.editorialOrder}</p>
                  {c.editorialNote &&
                    (c.porkCaution ? (
                      <MarginNote label="Pork caution" className="mt-4">
                        {c.editorialNote}
                      </MarginNote>
                    ) : (
                      <p className="mt-2 text-[14px] text-ink-2">{c.editorialNote}</p>
                    ))}
                </div>
              )}
              {d.memberDishes.length > 0 && (
                <div className="surface p-5">
                  <div className="mb-3 flex items-center gap-2 text-[12.5px] font-medium text-ink-2">
                    <Users className="size-4" /> Ordered by Palate Passport members
                  </div>
                  <ul className="flex flex-wrap gap-2">
                    {d.memberDishes.map((m) => (
                      <li key={m.name} className="rounded-full border border-rule-strong px-3 py-1 text-[13.5px]">
                        {m.name} <span className="text-ink-3">×{m.count}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {classics.length > 0 && (
                <div className="surface p-5">
                  <div className="mb-1 text-[12.5px] font-medium text-ink-2">Classics of the cuisine</div>
                  <p className="mb-3 text-[12.5px] text-ink-3">Not confirmed on this restaurant's menu — ask what they make.</p>
                  <ul className="space-y-2">
                    {classics.slice(0, 6).map((dish) => (
                      <li key={`${dish.tradition}-${dish.name}`} className="text-[14px]">
                        <span className="font-medium">{dish.name}</span>
                        {dish.note && <span className="text-ink-2"> — {dish.note}</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </section>

          {d.myVisits.length > 0 && (
            <section aria-labelledby="mine">
              <h2 id="mine" className="display-md mb-4">Your visits</h2>
              <ul className="space-y-3">
                {d.myVisits.map((v) => {
                  const t = cat?.bySlug.get(v.traditionSlug)
                  return (
                    <li key={v.id}>
                      <Link to={`/journal?entry=${v.id}`} className="lift surface flex items-center gap-4 p-4">
                        {t && <Stamp word={t.stampWord} motif={t.motif} region={t.region} date={v.visitedOn} rotation={-5} size={52} />}
                        <div className="min-w-0 flex-1">
                          <div className="font-medium">{formatDay(v.visitedOn)}</div>
                          <div className="truncate text-[13px] text-ink-2">{v.dishes.join(", ") || "No dishes noted"}</div>
                        </div>
                        {v.review ? <Stars value={v.review.overall} size={13} /> : <span className="text-[12.5px] text-terracotta-deep">Add review</span>}
                      </Link>
                    </li>
                  )
                })}
              </ul>
            </section>
          )}

          <section aria-labelledby="community">
            <div className="mb-4 flex items-end justify-between gap-4">
              <h2 id="community" className="display-md">From other travellers</h2>
              {c.community && (
                <span className="flex items-center gap-2 text-[13px] text-ink-2">
                  <Stars value={c.community.average} size={13} /> {c.community.average} · {c.community.count} public review{c.community.count > 1 ? "s" : ""}
                </span>
              )}
            </div>
            {d.communityReviews.length === 0 ? (
              <p className="text-[14px] text-ink-2">No public reviews yet. Reviews are private unless their author chooses to share them.</p>
            ) : (
              <ul className="space-y-4">
                {d.communityReviews.map((r, i) => (
                  <li key={i} className="border-b border-rule pb-4 last:border-b-0">
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-medium">{r.author}</span>
                      <Stars value={r.overall} size={13} />
                    </div>
                    <div className="text-[12.5px] text-ink-3">{formatDay(r.visitedOn)}</div>
                    {r.notes && <p className="mt-2 text-[14.5px] leading-relaxed">{r.notes}</p>}
                    {r.orderAgain && <p className="mt-1.5 text-[13.5px] text-ink-2">Would order again: {r.orderAgain}</p>}
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-4 text-[12px] text-ink-3">Ratings here come only from Palate Passport members' public reviews. OpenStreetMap does not publish ratings.</p>
          </section>
        </div>

        <aside className="space-y-5">
          <div className="surface overflow-hidden">
            <MapView items={[c]} center={{ lat: c.lat, lng: c.lng }} className="h-[220px] w-full" />
            <div className="space-y-3 p-4 text-[14px]">
              <div className="flex items-start gap-2.5">
                <Clock className="mt-0.5 size-4 shrink-0 text-ink-3" />
                <div className="min-w-0">
                  <OpenBadge card={c} />
                  {d.openingHours && <div className="mt-1 font-mono text-[12px] break-words text-ink-3">{d.openingHours}</div>}
                </div>
              </div>
              {d.phone && (
                <a href={`tel:${d.phone}`} className="flex items-center gap-2.5 hover:text-terracotta-deep">
                  <Phone className="size-4 text-ink-3" /> {d.phone}
                </a>
              )}
              {d.website && (
                <a href={d.website} target="_blank" rel="noreferrer" className="flex items-center gap-2.5 break-all hover:text-terracotta-deep">
                  <Globe className="size-4 shrink-0 text-ink-3" /> {d.website.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}
                </a>
              )}
              {c.halal && (
                <MarginNote label="Listed halal">Marked halal by its source. Ask if you need certification.</MarginNote>
              )}
              {(c.vegetarian || c.vegan) && <div className="text-[13px] text-ink-2">{c.vegan ? "Vegan options listed" : "Vegetarian options listed"}</div>}
            </div>
          </div>
          {primary && (
            <Link to={`/cuisine/${primary.slug}`} className="lift surface block p-5">
              <div className="text-[13px] font-medium" style={{ color: regionInk(primary.region) }}>
                About the cuisine
              </div>
              <div className="display-sm mt-1">{primary.name}</div>
              <p className="mt-2 line-clamp-3 text-[13.5px] text-ink-2">{primary.intro}</p>
            </Link>
          )}
          <p className="text-[12px] text-ink-3">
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
        </aside>
      </div>

      <div className="fixed inset-x-0 bottom-[calc(64px+env(safe-area-inset-bottom))] z-30 border-t border-rule bg-paper/95 px-4 py-3 backdrop-blur-md lg:hidden">
        <Button size="lg" className="w-full" onClick={() => stamp.open({ restaurant: c })}>
          {entry ? "Log another visit" : "I ate here — stamp it"}
        </Button>
      </div>
    </article>
  )
}
