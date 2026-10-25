import { lazy, useState } from "react"
import { Link, useNavigate, useParams } from "react-router"
import { ArrowLeft, ArrowRight } from "lucide-react"
import { toast } from "sonner"
import { EmptyState, ErrorState, MarginNote, Shimmer, Stars } from "@/components/bits"
import { RestaurantRow } from "@/components/restaurant/cards"
import { Stamp, regionInk } from "@/components/stamp/Stamp"
import { useStamp } from "@/components/stamp/StampFlow"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { formatDay, plural } from "@/lib/format"
import { useIsDesktop } from "@/lib/hooks"
import { useCatalog, useDiscover, useJournal, usePassport, useRemoveStamp } from "@/lib/queries"

const MobileTradition = lazy(() => import("@/mobile/MobileTradition").then((m) => ({ default: m.MobileTradition })))

export function TraditionPage() {
  return useIsDesktop() ? <DesktopTradition /> : <MobileTradition />
}

function DesktopTradition() {
  const { slug = "" } = useParams()
  const navigate = useNavigate()
  const catQ = useCatalog()
  const { data: passport } = usePassport()
  const stamp = useStamp()
  const t = catQ.data?.bySlug.get(slug)
  const entry = passport?.entries.find((e) => e.slug === slug)
  const nearby = useDiscover({ tradition: slug, radiusKm: 12 }, 6)
  const visits = useJournal({ tradition: slug })
  const remove = useRemoveStamp()
  const [confirm, setConfirm] = useState(false)

  if (catQ.isError) return <ErrorState className="mt-20" onRetry={() => catQ.refetch()} />
  if (catQ.isLoading) return <div className="mx-auto max-w-[1080px] px-4 pt-10 lg:px-10"><Shimmer className="h-[320px] rounded-2xl" /></div>
  if (!t || !catQ.data) return <EmptyState className="mt-20" title="We don't know that cuisine yet" action={<Button asChild variant="outline"><Link to="/passport">Back to your passport</Link></Button>} />

  const cat = catQ.data
  const ink = regionInk(t.region)
  const parent = t.parent ? cat.bySlug.get(t.parent) : undefined
  const children = cat.traditions.filter((x) => x.parent === t.slug)
  const restaurants = nearby.data?.pages[0]?.items ?? []
  const myVisits = visits.data?.pages.flatMap((p) => p.items) ?? []

  return (
    <div className="mx-auto max-w-[1080px] px-4 pt-5 sm:px-6 lg:px-10 lg:pt-10">
      <button type="button" onClick={() => navigate(-1)} className="mb-5 inline-flex items-center gap-1.5 text-[13.5px] text-ink-2 hover:text-ink">
        <ArrowLeft className="size-4" /> Back
      </button>

      <section className="visa-page relative overflow-hidden rounded-2xl border border-rule">
        <div className="h-1.5" style={{ background: ink }} />
        <div className="grid gap-8 p-6 sm:p-9 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
          <div className="min-w-0">
            <div className="label-mono" style={{ color: ink }}>
              {cat.regionById.get(t.region)?.name} · {t.kind === "cross-border" ? "Cross-border tradition" : t.kind === "regional" ? "Regional tradition" : "National cuisine"}
            </div>
            <h1 className="display-xl mt-2">{t.name}</h1>
            <p className="mt-2 text-[15px] text-ink-2">
              {t.origin}
              {parent && (
                <>
                  {" · part of "}
                  <Link to={`/cuisine/${parent.slug}`} className="link-ink">
                    {parent.name} cooking
                  </Link>
                </>
              )}
            </p>
            <p className="mt-5 max-w-[60ch] text-[16.5px] leading-relaxed">{t.intro}</p>
            {t.countries.length > 0 && (
              <p className="mt-4 text-[13px] text-ink-3">
                {t.countries.length > 1 ? "Countries" : "Country"}: {t.countries.map((c) => c.name).join(", ")}
              </p>
            )}
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Button size="lg" onClick={() => stamp.open({ tradition: t.slug })}>
                {entry ? "Log another visit" : `Stamp ${t.name}`}
              </Button>
              {entry && (
                <span className="text-[14px] text-ink-2">
                  First stamped {formatDay(entry.firstExperiencedOn)} · {plural(entry.visitCount, "visit")}
                </span>
              )}
            </div>
          </div>
          <div className="justify-self-center">
            <Stamp word={t.stampWord} motif={t.motif} region={t.region} variant={entry ? "inked" : "blank"} date={entry?.firstExperiencedOn} rotation={entry?.rotation} size={210} title={`${t.name} stamp`} />
          </div>
        </div>
      </section>

      <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section>
          <h2 className="display-md mb-4">Dishes to know</h2>
          <ol className="space-y-4">
            {t.dishes.map((d, i) => (
              <li key={d.name} className="flex gap-4 border-b border-rule pb-4 last:border-b-0">
                <span className="font-mono text-[12px] text-ink-3 tabular">{String(i + 1).padStart(2, "0")}</span>
                <div>
                  <div className="font-display text-[18px]">{d.name}</div>
                  {d.note && <p className="mt-0.5 text-[14px] text-ink-2">{d.note}</p>}
                </div>
              </li>
            ))}
          </ol>
          {t.porkNote && (
            <MarginNote label="If you avoid pork" className="mt-6">
              {t.porkNote}
            </MarginNote>
          )}
          {children.length > 0 && (
            <div className="mt-8">
              <h3 className="label-mono mb-3">Regional traditions</h3>
              <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4">
                {children.map((c) => {
                  const e = passport?.entries.find((x) => x.slug === c.slug)
                  return (
                    <li key={c.slug}>
                      <Link to={`/cuisine/${c.slug}`} className="flex flex-col items-center text-center">
                        <Stamp word={c.stampWord} motif={c.motif} region={c.region} variant={e ? "inked" : "blank"} date={e?.firstExperiencedOn} rotation={e?.rotation} size={78} />
                        <span className="mt-1.5 text-[12.5px] font-medium">{c.name}</span>
                      </Link>
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
        </section>

        <section>
          <div className="mb-2 flex items-end justify-between">
            <h2 className="display-md">Where to try it</h2>
            <Link to={`/explore?cuisine=${t.slug}`} className="inline-flex items-center gap-1 text-[14px] font-medium text-terracotta-deep hover:underline">
              All <ArrowRight className="size-4" />
            </Link>
          </div>
          <div className="surface px-4">
            {nearby.isLoading ? (
              <div className="space-y-3 py-4">
                <Shimmer className="h-16" />
                <Shimmer className="h-16" />
              </div>
            ) : restaurants.length === 0 ? (
              <div className="py-6 text-[14px] text-ink-2">
                <p>No places within 12 km are listed specifically as {t.name}. Try another neighbourhood, or stamp a meal you had elsewhere.</p>
                {parent && (
                  <p className="mt-2">
                    OpenStreetMap often lists regional kitchens under the broader cuisine —{" "}
                    <Link to={`/explore?cuisine=${parent.slug}`} className="font-medium text-terracotta-deep underline underline-offset-4">
                      browse {parent.name} places
                    </Link>{" "}
                    and check their menus.
                  </p>
                )}
              </div>
            ) : (
              restaurants.map((c) => <RestaurantRow key={c.id} card={c} />)
            )}
          </div>
        </section>
      </div>

      {myVisits.length > 0 && (
        <section className="mt-12">
          <h2 className="display-md mb-4">Your {t.name} journey</h2>
          <ol className="relative ml-3 border-l border-rule pl-6">
            {myVisits.map((v) => (
              <li key={v.id} className="relative pb-6 last:pb-0">
                <span className="absolute top-1.5 -left-[31px] size-2.5 rounded-full border-2 border-paper" style={{ background: ink }} />
                <Link to={`/journal?entry=${v.id}`} className="group block">
                  <div className="label-mono">{formatDay(v.visitedOn)}</div>
                  <div className="font-display text-[18px] group-hover:text-terracotta-deep">{v.placeName}</div>
                  <div className="mt-0.5 flex items-center gap-3 text-[13.5px] text-ink-2">
                    {v.review && <Stars value={v.review.overall} size={12} />}
                    {v.dishes.length > 0 && <span className="truncate">{v.dishes.join(", ")}</span>}
                  </div>
                </Link>
              </li>
            ))}
          </ol>
          <button type="button" onClick={() => setConfirm(true)} className="mt-8 text-[13px] text-ink-3 underline underline-offset-4 hover:text-destructive">
            Remove this stamp and its visits
          </button>
        </section>
      )}

      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove the {t.name} stamp?</AlertDialogTitle>
            <AlertDialogDescription>
              This deletes {plural(myVisits.length, "visit")} and their reviews and photos from your journal, on every device. It can't be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={async () => {
                await remove.mutateAsync(t.slug)
                toast(`${t.name} stamp removed`)
              }}
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
