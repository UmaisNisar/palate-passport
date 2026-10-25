import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { AnimatePresence, motion } from "motion/react"
import { Check, ChevronLeft, MapPin, Plus, Search, X } from "lucide-react"
import { toast } from "sonner"
import { Panel } from "@/components/Panel"
import { Dots } from "@/components/bits"
import { ReviewForm, StarInput, emptyReview, type ReviewDraft } from "@/components/review/ReviewForm"
import { Button } from "@/components/ui/button"
import { api, ApiError } from "@/lib/api"
import { distance, formatDay, uuid } from "@/lib/format"
import { haptic, useDebounced, useIsDesktop, useReducedMotion } from "@/lib/hooks"
import { todayIso, useLocationState } from "@/lib/location"
import { markInstallMoment } from "@/lib/pwa"
import { useCatalog, useCreateVisit, useDeleteVisit, useMe, usePassport, useSaveReview } from "@/lib/queries"
import type { CuisineTag, Tradition, Visit } from "@/lib/types"
import { cn } from "@/lib/utils"
import { Stamp, regionInk } from "./Stamp"

export interface StampTarget {
  restaurant?: { id: string; name: string; cuisines: Pick<CuisineTag, "slug" | "name" | "region">[]; editorialOrder?: string | null; neighbourhood?: string | null }
  tradition?: string
}

interface StampApi {
  open: (target: StampTarget) => void
}

const Ctx = createContext<StampApi>({ open: () => {} })
export const useStamp = () => useContext(Ctx)

const MobileStampScreen = lazy(() => import("@/mobile/MobileStamp").then((m) => ({ default: m.MobileStampScreen })))

export function StampProvider({ children }: { children: ReactNode }) {
  const desktop = useIsDesktop()
  const [target, setTarget] = useState<StampTarget | null>(null)
  const [session, setSession] = useState(0)
  const open = useCallback((t: StampTarget) => {
    setTarget(t)
    setSession((s) => s + 1)
  }, [])
  const value = useMemo(() => ({ open }), [open])
  return (
    <Ctx.Provider value={value}>
      {children}
      {target &&
        (desktop ? (
          <StampSheet key={session} target={target} onClose={() => setTarget(null)} />
        ) : (
          <Suspense fallback={null}>
            <MobileStampScreen key={session} target={target} onClose={() => setTarget(null)} />
          </Suspense>
        ))}
    </Ctx.Provider>
  )
}

export type Step = "confirm" | "stamped" | "review" | "done"

function suggestedDishes(order: string | null | undefined, t: Tradition | undefined) {
  const fromOrder = (order ?? "")
    .split(/,| or |;/i)
    .map((s) => s.replace(/^and\s+/i, "").trim())
    .filter((s) => s.length > 1 && s.length < 60)
  const fromTradition = t?.dishes.map((d) => d.name) ?? []
  const seen = new Set<string>()
  return [...fromOrder, ...fromTradition]
    .map((d) => d.charAt(0).toUpperCase() + d.slice(1))
    .filter((d) => {
      const k = d.toLowerCase()
      if (seen.has(k)) return false
      seen.add(k)
      return true
    })
    .slice(0, 9)
}

/**
 * One stamping session: everything the confirm → stamp → review flow needs, shared by the
 * desktop drawer and the phone's full-screen flow so both behave identically.
 */
export function useStampSession(target: StampTarget, close: () => void) {
  const { data: me } = useMe()
  const { data: cat } = useCatalog()
  const { data: passport } = usePassport(!!me)
  const loc = useLocationState()
  const create = useCreateVisit(me?.id)
  const del = useDeleteVisit()
  const saveReview = useSaveReview()

  // One id per sheet: a double tap or a network retry sends the same visit, never two.
  const visitId = useRef(uuid()).current
  const [step, setStep] = useState<Step>("confirm")
  const [restaurant, setRestaurant] = useState(target.restaurant ?? null)
  const [placeName, setPlaceName] = useState("")
  const [slug, setSlug] = useState(target.tradition ?? target.restaurant?.cuisines[0]?.slug ?? "")
  const [date, setDate] = useState(todayIso())
  const [dishes, setDishes] = useState<string[]>([])
  const [customDish, setCustomDish] = useState("")
  const [picking, setPicking] = useState<"restaurant" | "cuisine" | null>(target.restaurant ? null : "restaurant")
  const [error, setError] = useState<string | null>(null)
  const [newStamp, setNewStamp] = useState(false)
  const [queued, setQueued] = useState(false)
  const [savedVisit, setSavedVisit] = useState<Visit | null>(null)
  const [stampedBefore, setStampedBefore] = useState<number | null>(null)
  const [review, setReview] = useState<ReviewDraft>(() => emptyReview(!!me?.preferences.defaultReviewsPublic))

  const tradition = cat?.bySlug.get(slug)
  const entry = passport?.entries.find((e) => e.slug === slug)
  const alreadyStamped = !!entry && step === "confirm"
  const suggestions = suggestedDishes(restaurant?.editorialOrder, tradition)
  const canSubmit = !!tradition && (!!restaurant || placeName.trim().length > 1) && !create.isPending

  const yesterday = (() => {
    const d = new Date()
    d.setDate(d.getDate() - 1)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
  })()

  async function press() {
    if (!canSubmit || !tradition) return
    setError(null)
    haptic(8)
    setStampedBefore(passport?.stamped ?? null)
    const extra = customDish.trim()
    const allDishes = extra && !dishes.includes(extra) ? [...dishes, extra] : dishes
    if (allDishes !== dishes) {
      setDishes(allDishes)
      setCustomDish("")
    }
    try {
      const r = await create.mutateAsync({
        id: visitId,
        restaurantId: restaurant?.id ?? null,
        placeName: restaurant ? null : placeName.trim(),
        traditionSlug: slug,
        visitedOn: date,
        dishes: allDishes,
        review: null,
      })
      const isNew = r.kind === "saved" ? r.result.newStamp : !entry
      setNewStamp(isNew)
      setQueued(r.kind === "queued")
      markInstallMoment() // a first stamp is when the passport has earned a place on the home screen
      if (r.kind === "saved") setSavedVisit(r.result.visit)
      setStep("stamped")
      haptic(isNew ? [14, 40, 22] : 12)
      toast(isNew ? `${tradition.name} stamped` : `Visit added to your ${tradition.name} page`, {
        description: r.kind === "queued" ? "Saved on this device — it will sync when you're back online." : undefined,
        action: { label: "Undo", onClick: () => undo() },
        duration: 7000,
      })
    } catch (e) {
      setError((e as ApiError).message)
    }
  }

  async function undo() {
    try {
      await del.mutateAsync(visitId)
      toast("Stamp undone")
    } catch (e) {
      if ((e as ApiError).status !== 404) toast.error((e as ApiError).message)
    }
    close()
  }

  async function submitReview() {
    if (!review.overall) {
      setError("Choose a star rating to save your review — or skip it for now.")
      return
    }
    setError(null)
    try {
      await saveReview.mutateAsync({ visitId, review })
      setStep("done")
      haptic(10)
      setTimeout(close, 1100)
    } catch (e) {
      const err = e as ApiError
      setError(err.isNetwork ? "You're offline — your stamp is safe; add the review once you're connected." : err.message)
    }
  }

  return {
    me, cat, passport, loc, create, del, saveReview, visitId,
    step, setStep, restaurant, setRestaurant, placeName, setPlaceName, slug, setSlug, date, setDate,
    dishes, setDishes, customDish, setCustomDish, picking, setPicking, error, setError,
    newStamp, queued, savedVisit, stampedBefore, review, setReview,
    tradition, entry, alreadyStamped, suggestions, canSubmit, yesterday,
    press, undo, submitReview,
  }
}

function StampSheet({ target, onClose }: { target: StampTarget; onClose: () => void }) {
  const [open, setOpen] = useState(true)
  const close = () => setOpen(false)
  useEffect(() => {
    if (!open) {
      const t = setTimeout(onClose, 350)
      return () => clearTimeout(t)
    }
  }, [open, onClose])

  const reduced = useReducedMotion()
  const {
    passport, loc, create, del, saveReview, step, setStep, restaurant, setRestaurant, placeName, setPlaceName, slug, setSlug, date, setDate,
    dishes, setDishes, customDish, setCustomDish, picking, setPicking, error, newStamp, queued, review, setReview,
    tradition, entry, alreadyStamped, suggestions, canSubmit, yesterday, press, undo, submitReview,
  } = useStampSession(target, close)

  const title =
    step === "confirm" ? (alreadyStamped ? "Another visit" : "Stamp your passport") : step === "review" ? "How was it?" : step === "done" ? "In your journal" : newStamp ? "Stamped." : "Added to your journal"

  const footer =
    step === "confirm" ? (
      <div>
        {error && <p className="mb-2 text-[13px] text-destructive" role="alert">{error}</p>}
        <Button size="lg" className="w-full" disabled={!canSubmit} onClick={press}>
          {create.isPending ? <Dots /> : alreadyStamped ? "Add this visit" : "Press the stamp"}
        </Button>
        <p className="mt-2 text-center text-[12px] text-ink-3">Stamps are for meals you've actually eaten. You can undo for a few seconds after.</p>
      </div>
    ) : step === "stamped" ? (
      <div className="flex gap-2.5">
        <Button variant="outline" size="lg" className="flex-1" onClick={close}>
          Done
        </Button>
        <Button size="lg" className="flex-1" onClick={() => setStep("review")} disabled={queued}>
          Write it up
        </Button>
      </div>
    ) : step === "review" ? (
      <div>
        {error && <p className="mb-2 text-[13px] text-destructive" role="alert">{error}</p>}
        <div className="flex gap-2.5">
          <Button variant="ghost" size="lg" onClick={close}>
            Skip
          </Button>
          <Button size="lg" className="flex-1" onClick={submitReview} disabled={saveReview.isPending}>
            {saveReview.isPending ? <Dots /> : "Save to journal"}
          </Button>
        </div>
      </div>
    ) : null

  return (
    <Panel
      open={open}
      onOpenChange={(o) => !o && close()}
      eyebrow={tradition ? `${tradition.name} · ${tradition.origin}` : "New visit"}
      title={title}
      footer={footer}
      dismissible={!create.isPending}
    >
      <AnimatePresence mode="wait" initial={false}>
        {step === "confirm" && (
          <motion.div key="confirm" initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} transition={{ duration: 0.2 }}>
            <div className="mb-6 flex items-center gap-5">
              {tradition ? (
                <motion.div animate={create.isPending && !reduced ? { scale: 1.06, y: -3 } : { scale: 1, y: 0 }} transition={{ type: "spring", stiffness: 300, damping: 18 }}>
                  <Stamp
                    word={tradition.stampWord}
                    motif={tradition.motif}
                    region={tradition.region}
                    variant={entry ? "inked" : "blank"}
                    date={entry?.firstExperiencedOn}
                    rotation={entry?.rotation}
                    size={104}
                  />
                </motion.div>
              ) : (
                <div className="size-[104px] rounded-full border border-dashed border-rule-strong" />
              )}
              <p className="text-[14px] text-ink-2">
                {entry
                  ? `You first stamped ${tradition?.name} on ${formatDay(entry.firstExperiencedOn)}. This visit joins that page of your passport.`
                  : tradition
                    ? `Confirm where and when you ate, and this ${tradition.name} stamp is yours.`
                    : "Choose where you ate and which cuisine it was."}
              </p>
            </div>

            <Field label="Where">
              {picking === "restaurant" ? (
                <RestaurantPicker
                  lat={loc.lat}
                  lng={loc.lng}
                  onPick={(r) => {
                    setRestaurant(r)
                    setPlaceName("")
                    if (r.cuisines[0] && !r.cuisines.some((c) => c.slug === slug)) setSlug(r.cuisines[0].slug)
                    setPicking(null)
                  }}
                  onCustom={(name) => {
                    setRestaurant(null)
                    setPlaceName(name)
                    setPicking(null)
                    if (!slug) setPicking("cuisine")
                  }}
                  onCancel={restaurant || placeName ? () => setPicking(null) : undefined}
                />
              ) : (
                <div className="flex items-center gap-3 rounded-lg border border-rule bg-ivory px-3.5 py-3">
                  <MapPin className="size-4 shrink-0 text-ink-3" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{restaurant?.name ?? placeName}</div>
                    {restaurant?.neighbourhood && <div className="text-[12.5px] text-ink-3">{restaurant.neighbourhood}</div>}
                    {!restaurant && <div className="text-[12.5px] text-ink-3">Not in the directory — saved by name</div>}
                  </div>
                  <button type="button" className="text-[13px] font-medium text-terracotta" onClick={() => setPicking("restaurant")}>
                    Change
                  </button>
                </div>
              )}
            </Field>

            <Field label="Cuisine">
              {picking === "cuisine" || !tradition ? (
                <CuisinePicker
                  onPick={(s) => {
                    setSlug(s)
                    setPicking(null)
                  }}
                  preferred={restaurant?.cuisines.map((c) => c.slug)}
                />
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  {(restaurant?.cuisines.length ? restaurant.cuisines : [{ slug: tradition.slug, name: tradition.name, region: tradition.region }]).map((c) => (
                    <button
                      key={c.slug}
                      type="button"
                      aria-pressed={slug === c.slug}
                      onClick={() => setSlug(c.slug)}
                      className={cn("h-9 rounded-full border px-3.5 text-[13.5px] font-medium transition-colors", slug === c.slug ? "text-ivory" : "bg-transparent hover:bg-paper-2")}
                      style={slug === c.slug ? { background: regionInk(c.region), borderColor: regionInk(c.region) } : { borderColor: "var(--rule-strong)", color: regionInk(c.region) }}
                    >
                      {c.name}
                    </button>
                  ))}
                  <button type="button" className="h-9 px-2 text-[13px] text-ink-2 underline decoration-rule-strong underline-offset-4" onClick={() => setPicking("cuisine")}>
                    Something else
                  </button>
                </div>
              )}
            </Field>

            <Field label="When">
              <div className="flex flex-wrap items-center gap-2">
                {[
                  [todayIso(), "Today"],
                  [yesterday, "Yesterday"],
                ].map(([d, l]) => (
                  <Chip key={d} active={date === d} onClick={() => setDate(d)}>
                    {l}
                  </Chip>
                ))}
                <label className={cn("relative inline-flex h-9 items-center rounded-full border px-3.5 text-[13.5px]", date !== todayIso() && date !== yesterday ? "border-ink bg-ink text-paper" : "border-rule-strong text-ink-2")}>
                  {date !== todayIso() && date !== yesterday ? formatDay(date) : "Earlier…"}
                  <input
                    type="date"
                    value={date}
                    max={todayIso()}
                    min="1950-01-01"
                    onChange={(e) => e.target.value && setDate(e.target.value)}
                    className="absolute inset-0 cursor-pointer opacity-0"
                    aria-label="Pick the visit date"
                  />
                </label>
              </div>
            </Field>

            <Field label="What you ordered" hint="Optional">
              <div className="flex flex-wrap gap-2">
                {suggestions.map((d) => (
                  <Chip key={d} active={dishes.includes(d)} onClick={() => setDishes((xs) => (xs.includes(d) ? xs.filter((x) => x !== d) : [...xs, d]))}>
                    {dishes.includes(d) && <Check className="size-3.5" />}
                    {d}
                  </Chip>
                ))}
                {dishes
                  .filter((d) => !suggestions.includes(d))
                  .map((d) => (
                    <Chip key={d} active onClick={() => setDishes((xs) => xs.filter((x) => x !== d))}>
                      <Check className="size-3.5" />
                      {d}
                    </Chip>
                  ))}
              </div>
              <form
                className="mt-2.5 flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault()
                  const v = customDish.trim()
                  if (v && !dishes.includes(v)) setDishes((xs) => [...xs, v])
                  setCustomDish("")
                }}
              >
                <input
                  value={customDish}
                  onChange={(e) => setCustomDish(e.target.value)}
                  placeholder="Add a dish"
                  maxLength={120}
                  className="h-10 min-w-0 flex-1 rounded-lg border border-rule-strong bg-ivory px-3 text-[14px] outline-none placeholder:text-ink-3 focus-visible:border-terracotta"
                />
                <Button type="submit" variant="outline" size="icon" aria-label="Add dish" disabled={!customDish.trim()}>
                  <Plus />
                </Button>
              </form>
            </Field>
          </motion.div>
        )}

        {step === "stamped" && tradition && (
          <motion.div key="stamped" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, x: -12 }} className="flex flex-col items-center pt-4 text-center">
            <StampImpression tradition={tradition} date={entry?.firstExperiencedOn ?? date} rotation={entry?.rotation ?? -7} fresh={newStamp} pending={queued} />
            <p className="mt-6 max-w-xs text-[15px] text-ink-2">
              {queued
                ? "Saved on this device. It will sync to your account as soon as you're back online."
                : newStamp
                  ? `${passport ? `Stamp ${passport.stamped} of ${passport.total}. ` : ""}${tradition.name} is now part of your passport.`
                  : `Visit ${entry?.visitCount ?? ""} on your ${tradition.name} page.`}
            </p>
            <button type="button" onClick={undo} disabled={del.isPending} className="mt-2 text-[13px] text-ink-3 underline decoration-rule-strong underline-offset-4 hover:text-ink">
              {del.isPending ? "Undoing…" : "Undo — I didn't eat here"}
            </button>
            {!queued && (
              <div className="mt-8 w-full max-w-sm rounded-xl border border-rule bg-ivory px-5 py-5">
                <div className="mb-2 text-[14px] font-medium">Rate it while it's fresh?</div>
                <div className="flex justify-center">
                  <StarInput
                    value={review.overall || null}
                    label="Overall rating"
                    onChange={(v) => {
                      setReview({ ...review, overall: v ?? 0 })
                      if (v) setTimeout(() => setStep("review"), 260)
                    }}
                  />
                </div>
              </div>
            )}
          </motion.div>
        )}

        {step === "review" && (
          <motion.div key="review" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}>
            <button type="button" onClick={() => setStep("stamped")} className="mb-4 -ml-1 inline-flex items-center gap-1 text-[13px] text-ink-2 hover:text-ink">
              <ChevronLeft className="size-4" /> Back
            </button>
            <ReviewForm draft={review} onChange={setReview} />
          </motion.div>
        )}

        {step === "done" && (
          <motion.div key="done" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className="flex flex-col items-center pt-16 text-center">
            <motion.div
              initial={{ scale: 0.4, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: "spring", stiffness: 420, damping: 18 }}
              className="grid size-16 place-items-center rounded-full bg-sage-soft text-sage"
            >
              <Check className="size-8" strokeWidth={2.2} />
            </motion.div>
            <p className="display-sm mt-5">Written into your journal</p>
            <p className="mt-1 text-[14px] text-ink-2">{review.visibility === "public" ? "Shared on the restaurant page." : "Kept private."}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </Panel>
  )
}

/** The moment of stamping: the stamp lands with a little weight and the ink spreads. */
export function StampImpression({ tradition, date, rotation, fresh, pending }: { tradition: Tradition; date: string; rotation: number; fresh: boolean; pending: boolean }) {
  const reduced = useReducedMotion()
  const ink = regionInk(tradition.region)
  return (
    <div className="relative grid size-[220px] place-items-center">
      {fresh && !reduced && (
        <>
          <motion.span
            className="absolute inset-6 rounded-full"
            style={{ background: `radial-gradient(circle, color-mix(in srgb, ${ink} 22%, transparent), transparent 70%)` }}
            initial={{ scale: 0.4, opacity: 0 }}
            animate={{ scale: 1.25, opacity: [0, 0.9, 0] }}
            transition={{ duration: 0.9, delay: 0.16, ease: "easeOut" }}
          />
          {Array.from({ length: 10 }).map((_, i) => {
            const a = (i / 10) * Math.PI * 2
            return (
              <motion.span
                key={i}
                className="absolute size-1.5 rounded-full bg-gold"
                initial={{ x: 0, y: 0, opacity: 0 }}
                animate={{ x: Math.cos(a) * 118, y: Math.sin(a) * 118, opacity: [0, 1, 0] }}
                transition={{ duration: 0.85, delay: 0.2, ease: [0.2, 0.8, 0.2, 1] }}
              />
            )
          })}
        </>
      )}
      <motion.div
        initial={fresh && !reduced ? { scale: 1.9, opacity: 0, rotate: rotation - 14, filter: "blur(3px)" } : { opacity: 0 }}
        animate={{ scale: 1, opacity: 1, rotate: 0, filter: "blur(0px)" }}
        transition={fresh && !reduced ? { type: "spring", stiffness: 520, damping: 19, mass: 0.9 } : { duration: 0.25 }}
      >
        <Stamp word={tradition.stampWord} motif={tradition.motif} region={tradition.region} date={date} rotation={rotation} variant={pending ? "pending" : "inked"} size={196} title={`${tradition.name} stamp`} />
      </motion.div>
    </div>
  )
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="mb-6">
      <div className="mb-2 flex items-baseline justify-between">
        <span className="label-mono">{label}</span>
        {hint && <span className="text-[12px] text-ink-3">{hint}</span>}
      </div>
      {children}
    </div>
  )
}

export function Chip({ active, onClick, children }: { active?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13.5px] transition-colors",
        active ? "border-ink bg-ink text-paper" : "border-rule-strong text-ink-2 hover:border-ink/40 hover:text-ink",
      )}
    >
      {children}
    </button>
  )
}

interface SearchHit {
  id: string
  name: string
  address: string | null
  neighbourhood: string | null
  distanceKm: number
  cuisines: { slug: string; name: string }[]
}

export function RestaurantPicker({ lat, lng, onPick, onCustom, onCancel, listClassName }: {
  listClassName?: string
  lat: number
  lng: number
  onPick: (r: NonNullable<StampTarget["restaurant"]>) => void
  onCustom: (name: string) => void
  onCancel?: () => void
}) {
  const { data: cat } = useCatalog()
  const [q, setQ] = useState("")
  const dq = useDebounced(q, 250)
  const [hits, setHits] = useState<SearchHit[] | null>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (dq.trim().length < 2) {
      setHits(null)
      return
    }
    const ac = new AbortController()
    setLoading(true)
    api
      .get<SearchHit[]>("/restaurants/search", { q: dq, lat, lng }, { signal: ac.signal })
      .then(setHits)
      .catch(() => {})
      .finally(() => setLoading(false))
    return () => ac.abort()
  }, [dq, lat, lng])

  return (
    <div className="rounded-lg border border-rule bg-ivory">
      <div className="flex items-center gap-2 border-b border-rule px-3">
        <Search className="size-4 text-ink-3" />
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search restaurants by name"
          className="h-11 min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-ink-3"
          aria-label="Search restaurants"
        />
        {onCancel && (
          <button type="button" onClick={onCancel} aria-label="Cancel" className="text-ink-3 hover:text-ink">
            <X className="size-4" />
          </button>
        )}
      </div>
      <div className={cn("h-[220px] overflow-y-auto thin-scroll", listClassName)}>
        {loading && !hits && <div className="p-4 text-[13px] text-ink-3">Searching…</div>}
        {!hits && !loading && <div className="p-4 text-[13px] text-ink-3">Type at least two letters of the restaurant's name.</div>}
        {hits?.map((h) => (
          <button
            key={h.id}
            type="button"
            onClick={() =>
              onPick({
                id: h.id,
                name: h.name,
                neighbourhood: h.neighbourhood,
                cuisines: h.cuisines.map((c) => ({ ...c, region: cat?.bySlug.get(c.slug)?.region ?? "europe" })),
              })
            }
            className="flex w-full items-center gap-3 border-b border-rule/70 px-3.5 py-2.5 text-left last:border-b-0 hover:bg-paper-2/60"
          >
            <div className="min-w-0 flex-1">
              <div className="truncate text-[14.5px] font-medium">{h.name}</div>
              <div className="truncate text-[12.5px] text-ink-3">{[h.cuisines.map((c) => c.name).join(", "), h.address ?? h.neighbourhood].filter(Boolean).join(" · ")}</div>
            </div>
            <span className="shrink-0 text-[12px] text-ink-3 tabular">{distance(h.distanceKm)}</span>
          </button>
        ))}
        {hits && q.trim().length > 1 && (
          <button type="button" onClick={() => onCustom(q.trim())} className="flex w-full items-center gap-2 px-3.5 py-3 text-left text-[14px] text-terracotta hover:bg-paper-2/60">
            <Plus className="size-4" /> Somewhere not listed: “{q.trim()}”
          </button>
        )}
      </div>
    </div>
  )
}

export function CuisinePicker({ onPick, preferred, listClassName }: { onPick: (slug: string) => void; preferred?: string[]; listClassName?: string }) {
  const { data: cat } = useCatalog()
  const [q, setQ] = useState("")
  const list = useMemo(() => {
    if (!cat) return []
    const term = q.trim().toLowerCase()
    const all = cat.traditions.filter((t) => !term || t.name.toLowerCase().includes(term) || t.origin.toLowerCase().includes(term))
    return preferred?.length ? [...all.filter((t) => preferred.includes(t.slug)), ...all.filter((t) => !preferred.includes(t.slug))] : all
  }, [cat, q, preferred])
  return (
    <div className="rounded-lg border border-rule bg-ivory">
      <div className="flex items-center gap-2 border-b border-rule px-3">
        <Search className="size-4 text-ink-3" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a cuisine — Sichuan, Somali, Oaxacan…" className="h-11 min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-ink-3" aria-label="Search cuisines" />
      </div>
      <div className={cn("h-[220px] overflow-y-auto thin-scroll", listClassName)}>
        {list.map((t) => (
          <button key={t.slug} type="button" onClick={() => onPick(t.slug)} className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left hover:bg-paper-2/60">
            <span className="size-2 shrink-0 rounded-full" style={{ background: regionInk(t.region) }} />
            <span className="flex-1 text-[14.5px]">{t.name}</span>
            <span className="truncate text-[12px] text-ink-3">{cat?.regionById.get(t.region)?.name}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
