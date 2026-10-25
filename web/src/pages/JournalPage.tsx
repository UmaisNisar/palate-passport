import { lazy, useEffect, useMemo, useRef, useState } from "react"
import { Link, useSearchParams } from "react-router"
import { motion } from "motion/react"
import { Camera, Eye, Lock, Pencil, Search, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { Dots, EmptyState, ErrorState, Shimmer, Stars } from "@/components/bits"
import { Panel } from "@/components/Panel"
import { ReviewForm, draftFrom, emptyReview, type ReviewDraft } from "@/components/review/ReviewForm"
import { Stamp, regionInk } from "@/components/stamp/Stamp"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { ApiError } from "@/lib/api"
import { formatDay, formatMonth, parseDay } from "@/lib/format"
import { useDebounced, useIsDesktop } from "@/lib/hooks"
import { todayIso } from "@/lib/location"
import { useCatalog, useDeletePhoto, useDeleteReview, useDeleteVisit, useJournal, useMe, useSaveReview, useUpdateVisit, useUploadPhoto, useVisit } from "@/lib/queries"
import type { Visit } from "@/lib/types"
import { cn } from "@/lib/utils"

const MobileJournal = lazy(() => import("@/mobile/MobileJournal").then((m) => ({ default: m.MobileJournal })))

export function JournalPage() {
  return useIsDesktop() ? <DesktopJournal /> : <MobileJournal />
}

function DesktopJournal() {
  const [params, setParams] = useSearchParams()
  const { data: cat } = useCatalog()
  const [q, setQ] = useState("")
  const dq = useDebounced(q.trim(), 300)
  const [tradition, setTradition] = useState("")
  const [minRating, setMinRating] = useState(0)
  const [year, setYear] = useState("")
  const [publicOnly, setPublicOnly] = useState(false)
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
  const filtered = !!(dq || tradition || minRating || year || publicOnly)
  const openId = params.get("entry")

  const groups = useMemo(() => {
    const m = new Map<string, Visit[]>()
    for (const v of items) {
      const k = v.visitedOn.slice(0, 7)
      m.set(k, [...(m.get(k) ?? []), v])
    }
    return [...m.entries()]
  }, [items])

  const thisYear = new Date().getFullYear()
  const years = Array.from({ length: 6 }, (_, i) => String(thisYear - i))

  return (
    <div className="mx-auto max-w-[820px] px-4 pt-6 sm:px-6 lg:pt-12">
      <header>
        <div className="label-mono mb-2">Private by default</div>
        <h1 className="display-xl">Food journal</h1>
        <p className="mt-3 max-w-[52ch] text-[15px] text-ink-2">Every meal you've stamped, with what you ordered and what you thought. Only you can see these unless you share a review.</p>
      </header>

      <div className="mt-8 flex flex-wrap gap-2">
        <label className="flex h-10 min-w-[200px] flex-1 items-center gap-2 rounded-full border border-rule-strong bg-ivory px-3.5 focus-within:border-terracotta">
          <Search className="size-4 text-ink-3" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Restaurant, cuisine or note" className="min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-ink-3" aria-label="Search the journal" />
        </label>
        <select value={tradition} onChange={(e) => setTradition(e.target.value)} className="h-10 rounded-full border border-rule-strong bg-ivory px-3 text-[13.5px]" aria-label="Cuisine">
          <option value="">All cuisines</option>
          {cat?.traditions.map((t) => (
            <option key={t.slug} value={t.slug}>
              {t.name}
            </option>
          ))}
        </select>
        <select value={minRating} onChange={(e) => setMinRating(Number(e.target.value))} className="h-10 rounded-full border border-rule-strong bg-ivory px-3 text-[13.5px]" aria-label="Rating">
          <option value={0}>Any rating</option>
          {[5, 4, 3].map((r) => (
            <option key={r} value={r}>
              {r === 5 ? "5 stars" : `${r}+ stars`}
            </option>
          ))}
        </select>
        <select value={year} onChange={(e) => setYear(e.target.value)} className="h-10 rounded-full border border-rule-strong bg-ivory px-3 text-[13.5px]" aria-label="Year">
          <option value="">All time</option>
          {years.map((y) => (
            <option key={y}>{y}</option>
          ))}
        </select>
        <button type="button" aria-pressed={publicOnly} onClick={() => setPublicOnly(!publicOnly)} className={cn("h-10 rounded-full border px-3.5 text-[13.5px]", publicOnly ? "border-ink bg-ink text-paper" : "border-rule-strong text-ink-2")}>
          Shared only
        </button>
      </div>

      <div className="mt-8">
        {journal.isLoading ? (
          <div className="space-y-6">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex gap-5">
                <Shimmer className="h-14 w-12" />
                <Shimmer className="h-32 flex-1 rounded-lg" />
              </div>
            ))}
          </div>
        ) : journal.isError ? (
          <ErrorState message={(journal.error as Error).message} onRetry={() => journal.refetch()} />
        ) : items.length === 0 ? (
          filtered ? (
            <EmptyState title="No entries match" body="Try clearing a filter." />
          ) : (
            <EmptyState
              art={<Stamp word="FIRST MEAL" motif="bowl" region="europe" variant="blank" size={110} />}
              title="Your journal starts with your first stamp"
              body="When you stamp a visit, it lands here — ready for notes, ratings and photos."
              action={
                <Button asChild>
                  <Link to="/">Find a place to start</Link>
                </Button>
              }
            />
          )
        ) : (
          <>
            {total !== undefined && <p className="mb-6 text-[13px] text-ink-3">{total} {total === 1 ? "entry" : "entries"}</p>}
            {groups.map(([month, visits]) => (
              <section key={month} className="mb-10">
                <h2 className="display-sm mb-4 border-b border-rule pb-2 text-ink-2">{formatMonth(`${month}-01`)}</h2>
                <ol className="space-y-4">
                  {visits.map((v, i) => (
                    <EntryCard key={v.id} v={v} index={i} onOpen={() => setParams({ entry: v.id })} />
                  ))}
                </ol>
              </section>
            ))}
            {journal.hasNextPage && (
              <div className="pb-6 text-center">
                <Button variant="outline" onClick={() => journal.fetchNextPage()} disabled={journal.isFetchingNextPage}>
                  {journal.isFetchingNextPage ? "Loading…" : "Older entries"}
                </Button>
              </div>
            )}
          </>
        )}
      </div>

      {openId && <EntrySheet id={openId} onClose={() => setParams({}, { replace: true })} />}
    </div>
  )
}

function EntryCard({ v, index, onOpen }: { v: Visit; index: number; onOpen: () => void }) {
  const { data: cat } = useCatalog()
  const t = cat?.bySlug.get(v.traditionSlug)
  const day = parseDay(v.visitedOn)
  return (
    <motion.li initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(index, 8) * 0.03 }} className="flex gap-4 sm:gap-6">
      <div className="w-11 shrink-0 pt-3 text-center">
        <div className="font-display text-[28px] leading-none tabular">{day.getDate()}</div>
        <div className="label-mono mt-1">{day.toLocaleDateString(undefined, { weekday: "short" })}</div>
      </div>
      <button type="button" onClick={onOpen} className="lift surface flex min-w-0 flex-1 gap-4 p-4 text-left sm:p-5">
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="truncate font-display text-[19px]">{v.placeName}</div>
              {t && (
                <div className="text-[13px] font-medium" style={{ color: regionInk(t.region) }}>
                  {t.name}
                </div>
              )}
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 text-[12px] text-ink-3">
              {v.review?.visibility === "public" ? <Eye className="size-3.5 text-terracotta" /> : <Lock className="size-3.5" />}
              {v.review?.visibility === "public" ? "Shared" : "Private"}
            </span>
          </div>
          {v.review ? <Stars value={v.review.overall} size={13} className="mt-2" /> : <div className="mt-2 text-[12.5px] text-terracotta-deep">Add your thoughts</div>}
          {v.review?.notes && <p className="mt-2 line-clamp-2 font-display text-[15px] text-ink-2 italic">“{v.review.notes}”</p>}
          {v.dishes.length > 0 && (
            <p className="mt-2 truncate text-[13px] text-ink-2">
              <span className="label-mono mr-1.5">Ordered</span>
              {v.dishes.join(" · ")}
            </p>
          )}
          {v.photos.length > 0 && (
            <div className="mt-3 flex gap-2">
              {v.photos.slice(0, 4).map((p) => (
                <img key={p.id} src={`/api/photos/${p.id}`} alt="" loading="lazy" className="size-14 rounded-md object-cover" />
              ))}
            </div>
          )}
        </div>
        {t && (
          <div className="hidden shrink-0 sm:block">
            <Stamp word={t.stampWord} motif={t.motif} region={t.region} date={v.visitedOn} rotation={(index % 2 ? 1 : -1) * 6} size={74} />
          </div>
        )}
      </button>
    </motion.li>
  )
}

function EntrySheet({ id, onClose }: { id: string; onClose: () => void }) {
  const [open, setOpen] = useState(true)
  const close = () => setOpen(false)
  useEffect(() => {
    if (!open) {
      const t = setTimeout(onClose, 300)
      return () => clearTimeout(t)
    }
  }, [open, onClose])

  const { data: me } = useMe()
  const { data: cat } = useCatalog()
  const visitQ = useVisit(id)
  const v = visitQ.data
  const t = v ? cat?.bySlug.get(v.traditionSlug) : undefined
  const [mode, setMode] = useState<"view" | "review" | "visit">("view")
  const [draft, setDraft] = useState<ReviewDraft>(() => emptyReview(false))
  const [visitDraft, setVisitDraft] = useState({ visitedOn: "", dishes: "" })
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const saveReview = useSaveReview()
  const deleteReview = useDeleteReview()
  const updateVisit = useUpdateVisit()
  const deleteVisit = useDeleteVisit()
  const upload = useUploadPhoto()
  const deletePhoto = useDeletePhoto()

  const startReview = () => {
    if (!v) return
    setDraft(v.review ? draftFrom(v.review) : emptyReview(!!me?.preferences.defaultReviewsPublic))
    setError(null)
    setMode("review")
  }
  const startVisit = () => {
    if (!v) return
    setVisitDraft({ visitedOn: v.visitedOn, dishes: v.dishes.join(", ") })
    setError(null)
    setMode("visit")
  }

  const handleConflict = (e: unknown) => {
    const err = e as ApiError
    setError(err.message)
    if (err.status === 409) {
      toast("Updated on another device", { description: "We've loaded the latest version." })
      setMode("view")
    }
  }

  const footer =
    mode === "review" ? (
      <div>
        {error && <p className="mb-2 text-[13px] text-destructive" role="alert">{error}</p>}
        <div className="flex gap-2.5">
          <Button variant="ghost" size="lg" onClick={() => setMode("view")}>
            Cancel
          </Button>
          <Button
            size="lg"
            className="flex-1"
            disabled={saveReview.isPending}
            onClick={async () => {
              if (!draft.overall) return setError("Choose a star rating first.")
              try {
                await saveReview.mutateAsync({ visitId: id, review: draft })
                toast("Review saved")
                setMode("view")
              } catch (e) {
                handleConflict(e)
              }
            }}
          >
            {saveReview.isPending ? <Dots /> : "Save review"}
          </Button>
        </div>
      </div>
    ) : mode === "visit" ? (
      <div>
        {error && <p className="mb-2 text-[13px] text-destructive" role="alert">{error}</p>}
        <div className="flex gap-2.5">
          <Button variant="ghost" size="lg" onClick={() => setMode("view")}>
            Cancel
          </Button>
          <Button
            size="lg"
            className="flex-1"
            disabled={updateVisit.isPending}
            onClick={async () => {
              if (!v) return
              try {
                await updateVisit.mutateAsync({
                  id,
                  restaurantId: v.restaurant?.id ?? null,
                  placeName: v.restaurant ? null : v.placeName,
                  traditionSlug: v.traditionSlug,
                  visitedOn: visitDraft.visitedOn,
                  dishes: visitDraft.dishes.split(",").map((d) => d.trim()).filter(Boolean),
                  version: v.version,
                })
                toast("Visit updated")
                setMode("view")
              } catch (e) {
                handleConflict(e)
              }
            }}
          >
            {updateVisit.isPending ? <Dots /> : "Save changes"}
          </Button>
        </div>
      </div>
    ) : undefined

  return (
    <Panel open={open} onOpenChange={(o) => !o && close()} eyebrow={v ? formatDay(v.visitedOn) : "Journal entry"} title={v?.placeName ?? "Loading…"} footer={footer}>
      {visitQ.isLoading ? (
        <div className="space-y-3">
          <Shimmer className="h-6 w-1/2" />
          <Shimmer className="h-24" />
        </div>
      ) : visitQ.isError ? (
        <ErrorState message={(visitQ.error as ApiError).status === 404 ? "This entry was deleted, perhaps on another device." : undefined} onRetry={() => visitQ.refetch()} />
      ) : v && mode === "review" ? (
        <ReviewForm draft={draft} onChange={setDraft} />
      ) : v && mode === "visit" ? (
        <div className="space-y-5">
          <div>
            <label htmlFor="visitedOn" className="label-mono mb-2 block">
              Date
            </label>
            <input id="visitedOn" type="date" max={todayIso()} value={visitDraft.visitedOn} onChange={(e) => setVisitDraft({ ...visitDraft, visitedOn: e.target.value })} className="h-11 rounded-lg border border-rule-strong bg-ivory px-3" />
          </div>
          <div>
            <label htmlFor="dishes" className="label-mono mb-2 block">
              Dishes (comma separated)
            </label>
            <input id="dishes" value={visitDraft.dishes} onChange={(e) => setVisitDraft({ ...visitDraft, dishes: e.target.value })} className="h-11 w-full rounded-lg border border-rule-strong bg-ivory px-3" />
          </div>
        </div>
      ) : v ? (
        <div>
          <div className="flex items-center gap-4">
            {t && <Stamp word={t.stampWord} motif={t.motif} region={t.region} date={v.visitedOn} rotation={-6} size={84} />}
            <div className="min-w-0">
              {t && (
                <Link to={`/cuisine/${t.slug}`} className="font-medium" style={{ color: regionInk(t.region) }}>
                  {t.name}
                </Link>
              )}
              {v.restaurant && (
                <Link to={`/r/${v.restaurant.id}`} className="block text-[14px] text-ink-2 underline decoration-rule-strong underline-offset-4">
                  Open restaurant page
                </Link>
              )}
            </div>
          </div>

          <section className="mt-6">
            <div className="mb-2 flex items-center justify-between">
              <span className="label-mono">Ordered</span>
              <button type="button" onClick={startVisit} className="inline-flex items-center gap-1 text-[13px] text-ink-2 hover:text-ink">
                <Pencil className="size-3.5" /> Edit visit
              </button>
            </div>
            <p className="text-[15px]">{v.dishes.length ? v.dishes.join(" · ") : <span className="text-ink-3">Nothing noted</span>}</p>
          </section>

          <section className="mt-6 rounded-xl border border-rule bg-ivory p-4">
            {v.review ? (
              <>
                <div className="flex items-center justify-between">
                  <Stars value={v.review.overall} size={16} />
                  <span className="inline-flex items-center gap-1 text-[12.5px] text-ink-2">
                    {v.review.visibility === "public" ? <Eye className="size-3.5 text-terracotta" /> : <Lock className="size-3.5" />}
                    {v.review.visibility === "public" ? "Public on restaurant page" : "Private"}
                  </span>
                </div>
                {[v.review.food, v.review.value, v.review.ambience, v.review.service].some((x) => x) && (
                  <dl className="mt-3 grid grid-cols-2 gap-2 text-[13px]">
                    {(
                      [
                        ["Food", v.review.food],
                        ["Value", v.review.value],
                        ["Ambience", v.review.ambience],
                        ["Service", v.review.service],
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
                {v.review.notes && <p className="mt-3 font-display text-[16px] leading-relaxed whitespace-pre-line italic">“{v.review.notes}”</p>}
                {v.review.orderAgain && <p className="mt-3 text-[14px]"><span className="text-ink-3">Would order again:</span> {v.review.orderAgain}</p>}
                {v.review.surprise && <p className="mt-1.5 text-[14px]"><span className="text-ink-3">Surprised by:</span> {v.review.surprise}</p>}
                {v.review.nextTime && <p className="mt-1.5 text-[14px]"><span className="text-ink-3">Next time:</span> {v.review.nextTime}</p>}
                {v.review.wouldRecommend !== null && <p className="mt-1.5 text-[14px]">{v.review.wouldRecommend ? "Would recommend" : "Wouldn't recommend"}</p>}
                <div className="mt-4 flex gap-2">
                  <Button variant="outline" size="sm" onClick={startReview}>
                    <Pencil /> Edit review
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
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
                <p className="text-[14px] text-ink-2">No review yet.</p>
                <Button className="mt-3" onClick={startReview}>
                  Write about it
                </Button>
              </div>
            )}
          </section>

          <section className="mt-6">
            <div className="mb-2 flex items-center justify-between">
              <span className="label-mono">Photos · private</span>
              {v.photos.length < 6 && (
                <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-1 text-[13px] text-ink-2 hover:text-ink" disabled={upload.isPending}>
                  <Camera className="size-3.5" /> {upload.isPending ? "Uploading…" : "Add photo"}
                </button>
              )}
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={async (e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ""
                  if (!file) return
                  try {
                    await upload.mutateAsync({ visitId: id, file })
                  } catch (err) {
                    toast.error((err as ApiError).message ?? "That photo couldn't be uploaded.")
                  }
                }}
              />
            </div>
            {v.photos.length === 0 ? (
              <p className="text-[13.5px] text-ink-3">Add a photo of the table to remember it by.</p>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                {v.photos.map((p) => (
                  <div key={p.id} className="group relative aspect-square overflow-hidden rounded-lg bg-paper-2">
                    <img src={`/api/photos/${p.id}`} alt="Your food photo" loading="lazy" className="size-full object-cover" />
                    <button type="button" onClick={() => deletePhoto.mutate(p.id)} className="absolute top-1.5 right-1.5 grid size-8 place-items-center rounded-full bg-ivory/85 text-ink opacity-100 sm:opacity-0 sm:group-hover:opacity-100" aria-label="Delete photo">
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <button type="button" onClick={() => setConfirmDelete(true)} className="mt-10 inline-flex items-center gap-1.5 text-[13px] text-ink-3 hover:text-destructive">
            <Trash2 className="size-3.5" /> Delete this visit
          </button>

          <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete this visit?</AlertDialogTitle>
                <AlertDialogDescription>
                  Its review and photos go too. If it's your only {t?.name} visit, the stamp is removed from your passport.
                </AlertDialogDescription>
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
        </div>
      ) : null}
    </Panel>
  )
}
