import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Link, useSearchParams } from "react-router"
import { motion } from "motion/react"
import { Camera, Eye, Lock, Pencil, Plus, Search, SlidersHorizontal, Trash2, X } from "lucide-react"
import { toast } from "sonner"
import { Dots, EmptyState, ErrorState, Shimmer, Stars } from "@/components/bits"
import { Panel } from "@/components/Panel"
import { Stamp, regionInk } from "@/components/stamp/Stamp"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { ApiError } from "@/lib/api"
import { formatDay, parseDay, plural } from "@/lib/format"
import { useDebounced, useOnVisible, useReducedMotion, useStuck } from "@/lib/hooks"
import { todayIso } from "@/lib/location"
import { useCatalog, useDeletePhoto, useDeleteReview, useDeleteVisit, useJournal, usePassport, useUpdateVisit, useUploadPhoto, useVisit } from "@/lib/queries"
import type { Visit } from "@/lib/types"
import { cn } from "@/lib/utils"
import { Chip, CloseButton, Screen, ScreenBody, ScreenFooter, ScreenHeader } from "./kit"
import { ReviewFlow } from "./ReviewFlow"

const monthName = new Intl.DateTimeFormat(undefined, { month: "long" })

/**
 * The journal on a phone: a timeline of meals, month by month. Entries with a photo open up
 * into a picture; the rest sit quietly beside their stamp. Tap any entry for the full page.
 */
export function MobileJournal() {
  const [params, setParams] = useSearchParams()
  const { data: cat } = useCatalog()
  const { data: passport } = usePassport()
  const [q, setQ] = useState("")
  const [bar, stuck] = useStuck<HTMLDivElement>()
  const dq = useDebounced(q.trim(), 300)
  const [tradition, setTradition] = useState("")
  const [minRating, setMinRating] = useState(0)
  const [year, setYear] = useState("")
  const [publicOnly, setPublicOnly] = useState(false)
  const [sheet, setSheet] = useState(false)
  const filters = {
    q: dq || undefined,
    tradition: tradition || undefined,
    minRating: minRating || undefined,
    from: year ? `${year}-01-01` : undefined,
    to: year ? `${year}-12-31` : undefined,
    visibility: publicOnly ? "public" : undefined,
  }
  const journal = useJournal(filters)
  const items = useMemo(() => journal.data?.pages.flatMap((p) => p.items) ?? [], [journal.data])
  const total = journal.data?.pages[0]?.total
  const active = [tradition && cat?.bySlug.get(tradition)?.name, minRating && `${minRating}★+`, year, publicOnly && "Shared"].filter(Boolean) as string[]
  const filtered = !!(dq || active.length)
  const openId = params.get("entry")

  const groups = useMemo(() => {
    const m = new Map<string, Visit[]>()
    for (const v of items) {
      const k = v.visitedOn.slice(0, 7)
      m.set(k, [...(m.get(k) ?? []), v])
    }
    return [...m.entries()]
  }, [items])

  const more = useCallback(() => {
    if (journal.hasNextPage && !journal.isFetchingNextPage) void journal.fetchNextPage()
  }, [journal])
  const sentinel = useOnVisible<HTMLDivElement>(more, !!journal.hasNextPage)
  const thisYear = new Date().getFullYear()

  return (
    <div className="mx-auto max-w-2xl">
      <header className="px-4" style={{ paddingTop: "calc(env(safe-area-inset-top) + 22px)" }}>
        <div className="label-mono">Journal · private by default</div>
        <h1 className="mt-2 font-display text-[clamp(2.1rem,9.5vw,2.75rem)] leading-[1.02] tracking-[-0.025em]" style={{ fontVariationSettings: '"SOFT" 80, "WONK" 1', fontWeight: 380 }}>
          Food <span className="display-italic text-terracotta">memories</span>
        </h1>
        {total !== undefined && !filtered && total > 0 && (
          <p className="mt-2 text-[14px] text-ink-2">
            {plural(total, "meal")} · {plural(passport?.stamped ?? 0, "cuisine")} · {plural(passport?.countries ?? 0, "country", "countries")}
          </p>
        )}
      </header>

      <div ref={bar} data-stuck={stuck} className="sticky-bar sticky top-0 z-20 mt-4 px-4 pb-3" style={{ paddingTop: "calc(env(safe-area-inset-top) + 8px)" }}>
        <div className="flex gap-2">
          <label className="flex h-11 min-w-0 flex-1 items-center gap-2.5 rounded-full border border-rule-strong bg-ivory px-4 focus-within:border-terracotta">
            <Search className="size-4 shrink-0 text-ink-3" />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="A place, cuisine or note"
              enterKeyHint="search"
              className="min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-ink-3 [&::-webkit-search-cancel-button]:hidden"
              aria-label="Search the journal"
            />
            {q && (
              <button type="button" onClick={() => setQ("")} className="-mr-2 grid size-9 place-items-center text-ink-3" aria-label="Clear search">
                <X className="size-4" />
              </button>
            )}
          </label>
          <button type="button" onClick={() => setSheet(true)} className="press relative grid size-11 shrink-0 place-items-center rounded-full border border-rule-strong" aria-label={`Filter the journal${active.length ? `, ${active.length} active` : ""}`}>
            <SlidersHorizontal className="size-[18px]" />
            {active.length > 0 && <span className="absolute -top-0.5 -right-0.5 grid size-5 place-items-center rounded-full bg-terracotta text-[11px] text-primary-foreground">{active.length}</span>}
          </button>
        </div>
        {active.length > 0 && (
          <div className="scroll-x mt-2.5 flex items-center gap-2 overflow-x-auto">
            {active.map((a) => (
              <span key={a} className="inline-flex h-8 shrink-0 items-center rounded-full bg-ink px-3 text-[13px] text-paper">
                {a}
              </span>
            ))}
            <button
              type="button"
              className="h-8 shrink-0 px-2 text-[13px] text-ink-2 underline underline-offset-2"
              onClick={() => {
                setTradition("")
                setMinRating(0)
                setYear("")
                setPublicOnly(false)
              }}
            >
              Clear
            </button>
          </div>
        )}
      </div>

      <div className="px-4 pt-6">
        {journal.isLoading ? (
          <div className="space-y-6">
            <Shimmer className="aspect-[4/3] w-full rounded-2xl" />
            <div className="flex gap-4">
              <Shimmer className="h-14 w-12" />
              <Shimmer className="h-20 flex-1 rounded-lg" />
            </div>
          </div>
        ) : journal.isError ? (
          <ErrorState message={(journal.error as Error).message} onRetry={() => journal.refetch()} />
        ) : items.length === 0 ? (
          filtered ? (
            <EmptyState title="No entries match" body="Try another word, or clear a filter." />
          ) : (
            <EmptyState
              art={
                <div className="relative h-[150px] w-[220px]" aria-hidden>
                  <Stamp word="FIRST MEAL" motif="bowl" region="europe" variant="blank" size={120} className="absolute top-2 left-2" />
                  <Stamp word="NEXT STOP" motif="noodles" region="east-asia" variant="blank" size={96} className="absolute top-10 right-0 rotate-6 opacity-70" />
                </div>
              }
              title="Your journal starts with your first stamp"
              body="Stamp a meal you've eaten and it lands here — ready for a rating, a photo and a few lines to remember it by."
              action={
                <Button asChild size="lg">
                  <Link to="/">Find somewhere to start</Link>
                </Button>
              }
            />
          )
        ) : (
          <>
            {groups.map(([month, visits]) => {
              const d = parseDay(`${month}-01`)
              return (
                <section key={month} className="mb-10" aria-label={`${monthName.format(d)} ${d.getFullYear()}`}>
                  <h2 className="mb-5 flex items-baseline gap-2.5">
                    <span className="font-display text-[30px] leading-none italic" style={{ fontVariationSettings: '"SOFT" 100, "WONK" 1' }}>
                      {monthName.format(d)}
                    </span>
                    <span className="font-mono text-[12px] tracking-[0.12em] text-ink-3">{d.getFullYear() !== thisYear ? d.getFullYear() : ""}</span>
                    <span className="h-px flex-1 translate-y-[-5px] bg-rule" aria-hidden />
                  </h2>
                  <ol className="space-y-7">
                    {visits.map((v, i) => (
                      <Entry key={v.id} v={v} index={i} onOpen={() => setParams({ entry: v.id })} />
                    ))}
                  </ol>
                </section>
              )
            })}
            <div ref={sentinel} />
            {journal.hasNextPage && (
              <div className="pb-6 text-center">
                <Button variant="outline" size="lg" onClick={more} disabled={journal.isFetchingNextPage}>
                  {journal.isFetchingNextPage ? "Loading…" : "Older entries"}
                </Button>
              </div>
            )}
          </>
        )}
      </div>

      <Panel open={sheet} onOpenChange={setSheet} title="Filter the journal" height="medium" footer={<Button size="lg" className="w-full" onClick={() => setSheet(false)}>Show entries</Button>}>
        <section className="mb-7">
          <label htmlFor="j-cuisine" className="label-mono mb-2.5 block">
            Cuisine
          </label>
          <select id="j-cuisine" value={tradition} onChange={(e) => setTradition(e.target.value)} className="h-12 w-full rounded-xl border border-rule-strong bg-ivory px-3.5 text-[16px]">
            <option value="">All cuisines</option>
            {cat?.traditions.map((t) => (
              <option key={t.slug} value={t.slug}>
                {t.name}
              </option>
            ))}
          </select>
        </section>
        <section className="mb-7">
          <div className="label-mono mb-2.5">Rating</div>
          <div className="flex flex-wrap gap-2">
            {[0, 3, 4, 5].map((r) => (
              <Chip key={r} on={minRating === r} onClick={() => setMinRating(r)}>
                {r === 0 ? "Any" : r === 5 ? "★★★★★" : `${r}★ and up`}
              </Chip>
            ))}
          </div>
        </section>
        <section className="mb-7">
          <div className="label-mono mb-2.5">When</div>
          <div className="flex flex-wrap gap-2">
            <Chip on={!year} onClick={() => setYear("")}>
              All time
            </Chip>
            {Array.from({ length: 4 }, (_, i) => String(thisYear - i)).map((y) => (
              <Chip key={y} on={year === y} onClick={() => setYear(year === y ? "" : y)}>
                {y}
              </Chip>
            ))}
          </div>
        </section>
        <section>
          <div className="label-mono mb-2.5">Visibility</div>
          <Chip on={publicOnly} onClick={() => setPublicOnly(!publicOnly)}>
            Shared reviews only
          </Chip>
        </section>
      </Panel>

      {openId && <EntryScreen key={openId} id={openId} onClose={() => setParams({}, { replace: true })} />}
    </div>
  )
}

function Entry({ v, index, onOpen }: { v: Visit; index: number; onOpen: () => void }) {
  const { data: cat } = useCatalog()
  const reduced = useReducedMotion()
  const t = cat?.bySlug.get(v.traditionSlug)
  const day = parseDay(v.visitedOn)
  const photo = v.photos[0]
  const ink = t ? regionInk(t.region) : "var(--ink-3)"
  const anim = reduced ? {} : { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: { delay: Math.min(index, 6) * 0.04 } }

  if (photo)
    return (
      <motion.li {...anim}>
        <button type="button" onClick={onOpen} className="press block w-full text-left" aria-label={`${v.placeName}, ${formatDay(v.visitedOn)}`}>
          <div className="relative">
            <div className="aspect-[4/3] overflow-hidden rounded-2xl bg-paper-2">
              <img src={`/api/photos/${photo.id}`} alt="" loading="lazy" className="size-full object-cover" />
            </div>
            <span className="absolute top-3 left-3 rounded-full bg-[rgb(246_241_230/0.92)] px-2.5 py-1 font-mono text-[11px] tracking-[0.08em] text-[#152034] uppercase">
              {day.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}
            </span>
            {t && (
              <span className="absolute -right-1 -bottom-6 rounded-full bg-paper p-0.5">
                <Stamp word={t.stampWord} motif={t.motif} region={t.region} date={v.visitedOn} rotation={index % 2 ? 7 : -7} size={68} />
              </span>
            )}
          </div>
          <div className="pt-3 pr-20">
            <div className="font-mono text-[10.5px] font-medium tracking-[0.1em] uppercase" style={{ color: ink }}>
              {t?.name}
            </div>
            <div className="font-display text-[22px] leading-tight">{v.placeName}</div>
            <EntryMeta v={v} />
          </div>
        </button>
      </motion.li>
    )

  return (
    <motion.li {...anim}>
      <button type="button" onClick={onOpen} className="press flex w-full gap-4 text-left" aria-label={`${v.placeName}, ${formatDay(v.visitedOn)}`}>
        <div className="w-11 shrink-0 pt-1 text-center">
          <div className="font-display text-[30px] leading-none tabular">{day.getDate()}</div>
          <div className="label-mono mt-1">{day.toLocaleDateString(undefined, { weekday: "short" })}</div>
        </div>
        <div className="min-w-0 flex-1 border-l border-rule pl-4">
          <div className="font-mono text-[10.5px] font-medium tracking-[0.1em] uppercase" style={{ color: ink }}>
            {t?.name}
          </div>
          <div className="font-display text-[20px] leading-tight">{v.placeName}</div>
          <EntryMeta v={v} />
        </div>
        {t && <Stamp word={t.stampWord} motif={t.motif} region={t.region} date={v.visitedOn} rotation={index % 2 ? 6 : -6} size={58} className="mt-1" />}
      </button>
    </motion.li>
  )
}

function EntryMeta({ v }: { v: Visit }) {
  return (
    <>
      <div className="mt-1.5 flex items-center gap-2.5">
        {v.review ? <Stars value={v.review.overall} size={13} /> : <span className="text-[13px] text-terracotta-deep">Add your thoughts</span>}
        <span className="inline-flex items-center gap-1 text-[12px] text-ink-3">
          {v.review?.visibility === "public" ? <Eye className="size-3.5 text-terracotta" /> : <Lock className="size-3" />}
          {v.review?.visibility === "public" ? "Shared" : "Private"}
        </span>
        {v.pending && <span className="text-[12px] text-warn">Syncing…</span>}
      </div>
      {v.review?.notes && <p className="mt-1.5 line-clamp-2 font-display text-[15.5px] leading-snug text-ink-2 italic">“{v.review.notes}”</p>}
      {!v.review?.notes && v.dishes.length > 0 && <p className="mt-1.5 truncate text-[13px] text-ink-2">{v.dishes.join(" · ")}</p>}
    </>
  )
}

/** One meal, full screen: the photo, what you thought, what you ate — and every edit. */
function EntryScreen({ id, onClose }: { id: string; onClose: () => void }) {
  const [open, setOpen] = useState(true)
  useEffect(() => {
    if (!open) {
      const t = setTimeout(onClose, 300)
      return () => clearTimeout(t)
    }
  }, [open, onClose])
  const close = () => setOpen(false)

  const { data: cat } = useCatalog()
  const visitQ = useVisit(id)
  const v = visitQ.data
  const t = v ? cat?.bySlug.get(v.traditionSlug) : undefined
  const [mode, setMode] = useState<"view" | "review" | "visit">("view")
  const [confirmDelete, setConfirmDelete] = useState(false)
  const deleteReview = useDeleteReview()
  const deleteVisit = useDeleteVisit()
  const upload = useUploadPhoto()
  const deletePhoto = useDeletePhoto()
  const file = useRef<HTMLInputElement>(null)

  return (
    <Screen open={open} onOpenChange={(o) => !o && close()} label={v ? `${v.placeName}, ${formatDay(v.visitedOn)}` : "Journal entry"}>
      {mode === "review" && v ? (
        <ReviewFlow
          target={{
            visitId: v.id,
            placeName: v.placeName,
            restaurantId: v.restaurant?.id ?? null,
            traditionSlug: v.traditionSlug,
            visitedOn: v.visitedOn,
            dishes: v.dishes,
            version: v.version,
            review: v.review,
            photos: v.photos,
            suggestions: t?.dishes.map((d) => d.name).slice(0, 6) ?? [],
          }}
          onCancel={() => setMode("view")}
          onSaved={() => setMode("view")}
        />
      ) : mode === "visit" && v ? (
        <VisitEditor v={v} onDone={() => setMode("view")} />
      ) : (
        <>
          <ScreenHeader left={<CloseButton onClick={close} back label="Back to the journal" />} title={<span className="label-mono">{v ? formatDay(v.visitedOn) : ""}</span>} />
          <ScreenBody>
            {visitQ.isLoading ? (
              <div className="space-y-3 px-5">
                <Shimmer className="aspect-[4/3] w-full rounded-2xl" />
                <Shimmer className="h-8 w-2/3" />
              </div>
            ) : visitQ.isError || !v ? (
              <ErrorState message={(visitQ.error as ApiError)?.status === 404 ? "This entry was deleted, perhaps on another device." : undefined} onRetry={() => visitQ.refetch()} />
            ) : (
              <div className="pb-10">
                {v.photos[0] ? (
                  <div className="px-4">
                    <img src={`/api/photos/${v.photos[0].id}`} alt="Your food photo" className="aspect-[4/3] w-full rounded-2xl object-cover" />
                  </div>
                ) : (
                  t && (
                    <div className="visa-page mx-4 grid h-[180px] place-items-center rounded-2xl border border-rule">
                      <Stamp word={t.stampWord} motif={t.motif} region={t.region} date={v.visitedOn} rotation={-6} size={132} />
                    </div>
                  )
                )}
                <div className="px-5 pt-5">
                  {t && (
                    <Link to={`/cuisine/${t.slug}`} className="font-mono text-[11px] font-medium tracking-[0.12em] uppercase" style={{ color: regionInk(t.region) }}>
                      {t.name}
                    </Link>
                  )}
                  <h2 className="font-display text-[30px] leading-[1.05] tracking-[-0.02em]">{v.placeName}</h2>
                  {v.restaurant && (
                    <Link to={`/r/${v.restaurant.id}`} className="mt-1 inline-flex h-9 items-center text-[14px] text-ink-2 underline decoration-rule-strong underline-offset-4">
                      Open the restaurant page
                    </Link>
                  )}
                </div>

                <section className="mt-6 border-y border-rule px-5 py-5">
                  {v.review ? (
                    <>
                      <div className="flex items-center justify-between">
                        <Stars value={v.review.overall} size={18} />
                        <span className="inline-flex items-center gap-1 text-[12.5px] text-ink-2">
                          {v.review.visibility === "public" ? <Eye className="size-3.5 text-terracotta" /> : <Lock className="size-3.5" />}
                          {v.review.visibility === "public" ? "Shared on the restaurant page" : "Private"}
                        </span>
                      </div>
                      {v.review.notes && <p className="mt-4 font-display text-[19px] leading-relaxed whitespace-pre-line italic">“{v.review.notes}”</p>}
                      {[v.review.food, v.review.value, v.review.ambience, v.review.service].some((x) => x) && (
                        <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 text-[13.5px]">
                          {(
                            [
                              ["Food", v.review.food],
                              ["Value", v.review.value],
                              ["Service", v.review.service],
                              ["Ambience", v.review.ambience],
                            ] as const
                          )
                            .filter(([, x]) => x)
                            .map(([l, x]) => (
                              <div key={l} className="flex items-center justify-between gap-2">
                                <dt className="text-ink-2">{l}</dt>
                                <dd>
                                  <Stars value={x!} size={11} />
                                </dd>
                              </div>
                            ))}
                        </dl>
                      )}
                      {v.review.orderAgain && <p className="mt-3 text-[14px]"><span className="text-ink-3">Would order again:</span> {v.review.orderAgain}</p>}
                      {v.review.surprise && <p className="mt-1.5 text-[14px]"><span className="text-ink-3">Surprised by:</span> {v.review.surprise}</p>}
                      {v.review.nextTime && <p className="mt-1.5 text-[14px]"><span className="text-ink-3">Next time:</span> {v.review.nextTime}</p>}
                      {v.review.wouldRecommend !== null && <p className="mt-1.5 text-[14px]">{v.review.wouldRecommend ? "Would recommend" : "Wouldn't recommend"}</p>}
                      <div className="mt-5 flex gap-2">
                        <Button variant="outline" onClick={() => setMode("review")} disabled={v.pending}>
                          <Pencil /> Edit review
                        </Button>
                        <Button
                          variant="ghost"
                          disabled={deleteReview.isPending}
                          onClick={async () => {
                            await deleteReview.mutateAsync(id)
                            toast("Review deleted — the visit and stamp remain")
                          }}
                        >
                          Delete review
                        </Button>
                      </div>
                    </>
                  ) : (
                    <div className="text-center">
                      <p className="text-[14.5px] text-ink-2">No thoughts written down yet.</p>
                      <Button size="lg" className="mt-3" onClick={() => setMode("review")} disabled={v.pending}>
                        Write about it
                      </Button>
                    </div>
                  )}
                </section>

                <section className="mt-6 px-5">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="label-mono">What you had</span>
                    <button type="button" onClick={() => setMode("visit")} disabled={v.pending} className="inline-flex h-10 items-center gap-1 text-[13.5px] text-ink-2">
                      <Pencil className="size-3.5" /> Edit visit
                    </button>
                  </div>
                  <p className="text-[15.5px]">{v.dishes.length ? v.dishes.join(" · ") : <span className="text-ink-3">Nothing noted</span>}</p>
                </section>

                <section className="mt-7 px-5">
                  <div className="mb-2.5 flex items-center justify-between">
                    <span className="label-mono">Photos · always private</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {v.photos.map((p) => (
                      <div key={p.id} className="relative aspect-square overflow-hidden rounded-xl bg-paper-2">
                        <img src={`/api/photos/${p.id}`} alt="Your food photo" loading="lazy" className="size-full object-cover" />
                        <button type="button" onClick={() => deletePhoto.mutate(p.id)} className="absolute top-1 right-1 grid size-9 place-items-center rounded-full bg-[rgb(12_18_30/0.5)] text-white" aria-label="Delete photo">
                          <Trash2 className="size-4" />
                        </button>
                      </div>
                    ))}
                    {v.photos.length < 6 && !v.pending && (
                      <button type="button" onClick={() => file.current?.click()} disabled={upload.isPending} className="press grid aspect-square place-items-center rounded-xl border border-dashed border-rule-strong text-ink-2">
                        <span className="flex flex-col items-center gap-1.5 text-[12.5px]">
                          {upload.isPending ? <Dots /> : <Camera className="size-6" strokeWidth={1.5} />}
                          {upload.isPending ? "Adding…" : "Add photo"}
                        </span>
                      </button>
                    )}
                  </div>
                  <input
                    ref={file}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    onChange={async (e) => {
                      const f = e.target.files?.[0]
                      e.target.value = ""
                      if (!f) return
                      try {
                        await upload.mutateAsync({ visitId: id, file: f })
                      } catch (err) {
                        toast.error((err as ApiError).message ?? "That photo couldn't be uploaded.")
                      }
                    }}
                  />
                </section>

                <div className="mt-10 px-5">
                  <button type="button" onClick={() => setConfirmDelete(true)} className="inline-flex h-11 items-center gap-1.5 text-[13.5px] text-ink-3">
                    <Trash2 className="size-4" /> Delete this visit
                  </button>
                </div>
              </div>
            )}
          </ScreenBody>
        </>
      )}

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this visit?</AlertDialogTitle>
            <AlertDialogDescription>Its review and photos go too. If it's your only {t?.name} visit, the stamp comes off your passport.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={async () => {
                const r = await deleteVisit.mutateAsync(id)
                toast(r.stampRemoved ? "Visit deleted and stamp removed" : "Visit deleted")
                close()
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Screen>
  )
}

function VisitEditor({ v, onDone }: { v: Visit; onDone: () => void }) {
  const update = useUpdateVisit()
  const [date, setDate] = useState(v.visitedOn)
  const [dishes, setDishes] = useState(v.dishes)
  const [text, setText] = useState("")
  const [error, setError] = useState<string | null>(null)
  return (
    <>
      <ScreenHeader left={<CloseButton onClick={onDone} label="Cancel" />} title={<span className="label-mono">Edit visit</span>} />
      <ScreenBody className="px-5">
        <label htmlFor="v-date" className="label-mono mb-2 block">
          Date
        </label>
        <input id="v-date" type="date" max={todayIso()} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className="h-12 w-full rounded-xl border border-rule-strong bg-ivory px-3.5 text-[16px]" />
        <div className="label-mono mt-7 mb-2.5">Dishes</div>
        <div className="flex flex-wrap gap-2">
          {dishes.map((d) => (
            <button key={d} type="button" onClick={() => setDishes(dishes.filter((x) => x !== d))} className="press inline-flex h-10 items-center gap-1.5 rounded-full bg-ink px-4 text-[14px] text-paper" aria-label={`Remove ${d}`}>
              {d} <X className="size-3.5" />
            </button>
          ))}
        </div>
        <form
          className={cn("flex gap-2", dishes.length ? "mt-3" : "")}
          onSubmit={(e) => {
            e.preventDefault()
            const t = text.trim()
            if (t && !dishes.includes(t)) setDishes([...dishes, t])
            setText("")
          }}
        >
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a dish" maxLength={120} enterKeyHint="done" className="h-12 min-w-0 flex-1 rounded-xl border border-rule-strong bg-ivory px-4 text-[16px] outline-none focus:border-terracotta" />
          <Button type="submit" variant="outline" size="icon-lg" aria-label="Add dish" disabled={!text.trim()}>
            <Plus />
          </Button>
        </form>
      </ScreenBody>
      <ScreenFooter>
        {error && (
          <p className="mb-2 text-[13px] text-destructive" role="alert">
            {error}
          </p>
        )}
        <Button
          size="lg"
          className="w-full"
          disabled={update.isPending}
          onClick={async () => {
            setError(null)
            const extra = text.trim()
            try {
              await update.mutateAsync({
                id: v.id,
                restaurantId: v.restaurant?.id ?? null,
                placeName: v.restaurant ? null : v.placeName,
                traditionSlug: v.traditionSlug,
                visitedOn: date,
                dishes: extra && !dishes.includes(extra) ? [...dishes, extra] : dishes,
                version: v.version,
              })
              toast("Visit updated")
              onDone()
            } catch (e) {
              const err = e as ApiError
              if (err.status === 409) toast("Updated on another device", { description: "We've loaded the latest version." })
              setError(err.message)
            }
          }}
        >
          {update.isPending ? <Dots /> : "Save changes"}
        </Button>
      </ScreenFooter>
    </>
  )
}
