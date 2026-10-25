import { useState } from "react"
import { Link, useParams } from "react-router"
import { motion } from "motion/react"
import { ArrowRight, ChevronLeft } from "lucide-react"
import { toast } from "sonner"
import { EmptyState, ErrorState, MarginNote, Shimmer, Stars } from "@/components/bits"
import { Stamp, regionInk } from "@/components/stamp/Stamp"
import { useStamp } from "@/components/stamp/StampFlow"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { formatDay, plural } from "@/lib/format"
import { useReducedMotion } from "@/lib/hooks"
import { dishPhoto, sized } from "@/lib/photos"
import { useCatalog, useDiscover, useJournal, usePassport, useRemoveStamp } from "@/lib/queries"
import { RailCard } from "./cards"
import { ActionBar, BarSpacer, FloatButton, PhotoCredit, PhotoFrame, useBack, useCuisinePhoto } from "./kit"

/** A cuisine as a full-screen feature: the photograph, its story, its dishes, where to find it. */
export function MobileTradition() {
  const { slug = "" } = useParams()
  const back = useBack("/passport")
  const catQ = useCatalog()
  const { data: passport } = usePassport()
  const stamp = useStamp()
  const reduced = useReducedMotion()
  const t = catQ.data?.bySlug.get(slug)
  const { photo } = useCuisinePhoto(slug)
  const entry = passport?.entries.find((e) => e.slug === slug)
  const nearby = useDiscover({ tradition: slug, radiusKm: 12 }, 8)
  const visits = useJournal({ tradition: slug })
  const remove = useRemoveStamp()
  const [confirm, setConfirm] = useState(false)

  if (catQ.isError) return <ErrorState className="mt-24" onRetry={() => catQ.refetch()} />
  if (catQ.isLoading) return <Shimmer className="h-[56svh] w-full rounded-none" />
  if (!t || !catQ.data)
    return (
      <EmptyState
        className="mt-24"
        title="We don't know that cuisine yet"
        action={
          <Button asChild variant="outline">
            <Link to="/passport">Back to your passport</Link>
          </Button>
        }
      />
    )

  const cat = catQ.data
  const ink = regionInk(t.region)
  const parent = t.parent ? cat.bySlug.get(t.parent) : undefined
  const children = cat.traditions.filter((x) => x.parent === t.slug)
  const restaurants = nearby.data?.pages[0]?.items ?? []
  const myVisits = visits.data?.pages.flatMap((p) => p.items) ?? []
  const kind = t.kind === "cross-border" ? "Cross-border tradition" : t.kind === "regional" ? "Regional tradition" : "National cuisine"

  return (
    <article className="mx-auto max-w-2xl">
      <div className="relative">
        <PhotoFrame photo={photo} tradition={t} width={960} eager className="h-[min(58svh,480px)] w-full">
          <div className="scrim-b absolute inset-0" aria-hidden />
          <div className="scrim-t absolute inset-0" aria-hidden />
        </PhotoFrame>
        <div className="absolute inset-x-0 top-0 flex justify-between px-3" style={{ paddingTop: "calc(env(safe-area-inset-top) + 8px)" }}>
          <FloatButton onClick={back} label="Back">
            <ChevronLeft className="size-6" strokeWidth={1.8} />
          </FloatButton>
        </div>
        <div className="absolute inset-x-0 bottom-0 px-5 pb-6 text-[#f6f1e6]">
          <div className="font-mono text-[11px] font-medium tracking-[0.14em] text-[#e6cf95] uppercase">
            {cat.regionById.get(t.region)?.name} · {kind}
          </div>
          <h1 className="mt-1 pr-24 font-display text-[clamp(2.4rem,11vw,3.2rem)] leading-[0.98] tracking-[-0.025em] text-[#f6f1e6]" style={{ fontVariationSettings: '"SOFT" 90, "WONK" 1', fontWeight: 380 }}>
            {t.name}
          </h1>
          <p className="mt-1.5 text-[14px] text-[#f6f1e6]/80">{t.origin}</p>
        </div>
        <motion.div
          className="absolute right-4 -bottom-10"
          initial={reduced ? false : { scale: 1.3, opacity: 0, rotate: -10 }}
          animate={{ scale: 1, opacity: 1, rotate: 0 }}
          transition={{ type: "spring", stiffness: 300, damping: 20, delay: 0.15 }}
        >
          <span className="block rounded-full bg-paper p-1">
            <Stamp word={t.stampWord} motif={t.motif} region={t.region} variant={entry ? "inked" : "blank"} date={entry?.firstExperiencedOn} rotation={entry?.rotation ?? -6} size={96} title={entry ? `${t.name}, stamped ${formatDay(entry.firstExperiencedOn)}` : `${t.name}, not yet stamped`} />
          </span>
        </motion.div>
      </div>

      <div className="px-5 pt-4">
        <PhotoCredit photo={photo} className="pr-28" />
        <p className="mt-3 pr-24 text-[13.5px] font-medium" style={{ color: ink }}>
          {entry ? `Stamped ${formatDay(entry.firstExperiencedOn)} · ${plural(entry.visitCount, "visit")}` : "Not yet in your passport"}
        </p>
        {parent && (
          <p className="mt-1 text-[13.5px] text-ink-2">
            Part of{" "}
            <Link to={`/cuisine/${parent.slug}`} className="link-ink">
              {parent.name} cooking
            </Link>
          </p>
        )}

        <p className="drop-cap mt-6 text-[17px] leading-[1.6]">{t.intro}</p>
        {t.countries.length > 0 && (
          <p className="mt-4 text-[13px] text-ink-3">
            {t.countries.length > 1 ? "Countries" : "Country"}: {t.countries.map((c) => c.name).join(", ")}
          </p>
        )}
      </div>

      <section className="mt-10 px-5" aria-labelledby="dishes">
        <h2 id="dishes" className="label-mono mb-4">
          Dishes to know
        </h2>
        <ol className="space-y-5">
          {t.dishes.map((d, i) => {
            const p = dishPhoto(t.slug, d.name)
            return (
              <li key={d.name} className="flex gap-4">
                {p ? (
                  <img src={sized(p.src, 330)} alt="" loading="lazy" className="size-16 shrink-0 rounded-xl object-cover" />
                ) : (
                  <span className="grid size-16 shrink-0 place-items-center rounded-xl border border-rule font-display text-[22px] text-ink-3 tabular">{i + 1}</span>
                )}
                <div className="min-w-0 pt-0.5">
                  <div className="font-display text-[19px] leading-tight">{d.name}</div>
                  {d.note && <p className="mt-0.5 text-[14px] leading-snug text-ink-2">{d.note}</p>}
                </div>
              </li>
            )
          })}
        </ol>
        {t.porkNote && (
          <MarginNote label="If you avoid pork" className="mt-7">
            {t.porkNote}
          </MarginNote>
        )}
      </section>

      {children.length > 0 && (
        <section className="mt-10" aria-labelledby="regional">
          <h2 id="regional" className="label-mono mb-3 px-5">
            Regional traditions
          </h2>
          <div className="scroll-x flex gap-2 overflow-x-auto px-4">
            {children.map((c) => {
              const e = passport?.entries.find((x) => x.slug === c.slug)
              return (
                <Link key={c.slug} to={`/cuisine/${c.slug}`} className="press flex w-[92px] shrink-0 flex-col items-center text-center">
                  <Stamp word={c.stampWord} motif={c.motif} region={c.region} variant={e ? "inked" : "blank"} date={e?.firstExperiencedOn} rotation={e?.rotation} size={80} />
                  <span className="mt-1.5 line-clamp-2 text-[12.5px] leading-tight font-medium">{c.name}</span>
                </Link>
              )
            })}
          </div>
        </section>
      )}

      <section className="mt-11" aria-labelledby="where">
        <div className="mb-3.5 flex items-end justify-between px-5">
          <h2 id="where" className="font-display text-[23px] leading-tight">
            Where to try it
          </h2>
          <Link to={`/explore?cuisine=${t.slug}`} className="press inline-flex h-10 items-center gap-1 text-[14px] font-medium text-terracotta-deep">
            On the map <ArrowRight className="size-4" />
          </Link>
        </div>
        {nearby.isLoading ? (
          <div className="flex gap-3.5 px-4">
            <Shimmer className="aspect-[4/4.6] w-[min(68vw,264px)] shrink-0 rounded-[14px]" />
            <Shimmer className="aspect-[4/4.6] w-[min(68vw,264px)] shrink-0 rounded-[14px]" />
          </div>
        ) : restaurants.length === 0 ? (
          <div className="px-5 text-[14px] text-ink-2">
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
          <div className="scroll-x flex snap-x snap-mandatory scroll-px-4 gap-3.5 overflow-x-auto px-4 pb-1">
            {restaurants.map((c) => (
              <RailCard key={c.id} card={c} />
            ))}
            <div className="w-1 shrink-0" aria-hidden />
          </div>
        )}
      </section>

      {myVisits.length > 0 && (
        <section className="mt-11 px-5" aria-labelledby="journey">
          <h2 id="journey" className="font-display text-[23px] leading-tight">
            Your {t.name} journey
          </h2>
          <ol className="relative mt-4 ml-1.5 border-l border-rule pl-5">
            {myVisits.map((v) => (
              <li key={v.id} className="relative pb-5 last:pb-0">
                <span className="absolute top-2 -left-[25px] size-2.5 rounded-full border-2 border-paper" style={{ background: ink }} />
                <Link to={`/journal?entry=${v.id}`} className="press block">
                  <div className="label-mono">{formatDay(v.visitedOn)}</div>
                  <div className="font-display text-[18px]">{v.placeName}</div>
                  <div className="mt-0.5 flex items-center gap-3 text-[13.5px] text-ink-2">
                    {v.review && <Stars value={v.review.overall} size={12} />}
                    {v.dishes.length > 0 && <span className="truncate">{v.dishes.join(", ")}</span>}
                  </div>
                </Link>
              </li>
            ))}
          </ol>
          <button type="button" onClick={() => setConfirm(true)} className="mt-6 h-11 text-[13px] text-ink-3 underline underline-offset-4">
            Remove this stamp and its visits
          </button>
        </section>
      )}

      <BarSpacer />
      <ActionBar>
        <Button variant="outline" size="lg" className="flex-1" asChild>
          <Link to={`/explore?cuisine=${t.slug}`}>Find places</Link>
        </Button>
        <Button size="lg" className="flex-[1.4]" onClick={() => stamp.open({ tradition: t.slug })}>
          {entry ? "Log a visit" : `Stamp ${t.name}`}
        </Button>
      </ActionBar>

      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove the {t.name} stamp?</AlertDialogTitle>
            <AlertDialogDescription>This deletes {plural(myVisits.length, "visit")} and their reviews and photos from your journal, on every device. It can't be undone.</AlertDialogDescription>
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
    </article>
  )
}
