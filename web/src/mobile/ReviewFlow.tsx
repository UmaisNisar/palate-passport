import { useEffect, useRef, useState, type ReactNode } from "react"
import { AnimatePresence, motion } from "motion/react"
import { Camera, Check, Plus, Star, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { Dots } from "@/components/bits"
import { VisibilityToggle, emptyReview, draftFrom, type ReviewDraft } from "@/components/review/ReviewForm"
import { Button } from "@/components/ui/button"
import { ApiError } from "@/lib/api"
import { haptic, useReducedMotion } from "@/lib/hooks"
import { useDeletePhoto, useMe, useSaveReview, useUpdateVisit, useUploadPhoto, useVisit } from "@/lib/queries"
import type { Photo, Review, Visit } from "@/lib/types"
import { cn } from "@/lib/utils"
import { CloseButton, Screen, ScreenBody, ScreenFooter, ScreenHeader } from "./kit"

export interface ReviewTarget {
  visitId: string
  placeName: string
  restaurantId: string | null
  traditionSlug: string
  visitedOn: string
  dishes: string[]
  /** The visit's version; null while the visit is only queued on this device. */
  version: number | null
  review: Review | null
  photos: Photo[]
  suggestions: string[]
}

const STEPS = ["Rate it", "What you tried", "How it was", "The memory", "Save"] as const
const WORDS = ["", "Not for me", "It was fine", "Good", "Really good", "Unforgettable"]

interface Stored {
  draft: ReviewDraft
  dishes: string[]
  step: number
  at: number
}
const storeKey = (id: string) => `pp.reviewDraft.${id}`
function readStored(id: string): Stored | null {
  try {
    const raw = localStorage.getItem(storeKey(id))
    return raw ? (JSON.parse(raw) as Stored) : null
  } catch {
    return null
  }
}
function writeStored(id: string, v: Stored | null) {
  try {
    if (v) localStorage.setItem(storeKey(id), JSON.stringify(v))
    else localStorage.removeItem(storeKey(id))
  } catch {
    /* storage unavailable: the draft just won't survive a reload */
  }
}

/**
 * Writing a review on a phone, one small question at a time. Only the star rating is needed;
 * every later step can be skipped, and "Save" is always one tap away once rated. What you type
 * is kept on this device until it's saved, so leaving mid-way loses nothing.
 */
export function ReviewFlow({ target, onCancel, onSaved, startOverall }: { target: ReviewTarget; onCancel: () => void; onSaved: () => void; startOverall?: number }) {
  const { data: me } = useMe()
  const reduced = useReducedMotion()
  const [stored] = useState(() => readStored(target.visitId))
  const [restored, setRestored] = useState(!!stored)
  const [draft, setDraft] = useState<ReviewDraft>(
    () => stored?.draft ?? (target.review ? draftFrom(target.review) : emptyReview(!!me?.preferences.defaultReviewsPublic, startOverall ?? 0)),
  )
  const [dishes, setDishes] = useState<string[]>(() => stored?.dishes ?? target.dishes)
  const [step, setStep] = useState(() => stored?.step ?? (startOverall ? 1 : 0))
  const [dir, setDir] = useState(1)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const saveReview = useSaveReview()
  const updateVisit = useUpdateVisit()
  const busy = saveReview.isPending || updateVisit.isPending

  // Keep the draft on this device as it's written.
  useEffect(() => {
    if (done) return
    const t = setTimeout(() => writeStored(target.visitId, { draft, dishes, step, at: Date.now() }), 250)
    return () => clearTimeout(t)
  }, [draft, dishes, step, done, target.visitId])

  const set = <K extends keyof ReviewDraft>(k: K, v: ReviewDraft[K]) => setDraft((d) => ({ ...d, [k]: v }))
  const go = (n: number) => {
    setError(null)
    setDir(n > step ? 1 : -1)
    setStep(Math.max(0, Math.min(STEPS.length - 1, n)))
  }
  const dishesChanged = dishes.join("\u0000") !== target.dishes.join("\u0000")

  async function save() {
    if (busy) return
    if (!draft.overall) {
      go(0)
      setError("Choose a star rating first.")
      return
    }
    setError(null)
    try {
      if (dishesChanged && target.version != null)
        await updateVisit.mutateAsync({
          id: target.visitId,
          restaurantId: target.restaurantId,
          placeName: target.restaurantId ? null : target.placeName,
          traditionSlug: target.traditionSlug,
          visitedOn: target.visitedOn,
          dishes,
          version: target.version,
        })
      await saveReview.mutateAsync({ visitId: target.visitId, review: draft })
      writeStored(target.visitId, null)
      haptic([10, 30, 14])
      setDone(true)
      setTimeout(onSaved, reduced ? 500 : 1100)
    } catch (e) {
      const err = e as ApiError
      if (err.status === 409) {
        toast("Updated on another device", { description: "Your draft is kept here — check the latest version and save again." })
        setError("This visit changed on another device. Your draft is safe; save again to apply it.")
      } else setError(err.isNetwork ? "You're offline. Your draft is kept on this device — save once you're connected." : err.message)
    }
  }

  if (done)
    return (
      <ScreenBody className="grid place-items-center px-6 text-center">
        <div>
          <motion.div
            initial={reduced ? false : { scale: 0.4, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: "spring", stiffness: 420, damping: 18 }}
            className="mx-auto grid size-16 place-items-center rounded-full bg-sage-soft text-sage"
          >
            <Check className="size-8" strokeWidth={2.2} />
          </motion.div>
          <p className="display-sm mt-5">Written into your journal</p>
          <p className="mt-1 text-[14px] text-ink-2">{draft.visibility === "public" ? "Shared on the restaurant page." : "Kept private — only you can see it."}</p>
        </div>
      </ScreenBody>
    )

  const last = step === STEPS.length - 1
  const hasContent = [
    !!draft.overall,
    dishes.length > 0 || !!draft.orderAgain,
    [draft.food, draft.value, draft.ambience, draft.service, draft.wouldRecommend].some((x) => x !== null),
    !!(draft.notes || draft.surprise || draft.nextTime),
    true,
  ][step]

  return (
    <>
      <ScreenHeader
        left={<CloseButton onClick={onCancel} label="Close — your draft is kept" />}
        title={
          <div className="flex flex-col items-center gap-1.5" aria-label={`Step ${step + 1} of ${STEPS.length}: ${STEPS[step]}`}>
            <span className="label-mono">{STEPS[step]}</span>
            <span className="flex gap-1" aria-hidden>
              {STEPS.map((_, i) => (
                <span key={i} className={cn("h-1 rounded-full transition-all duration-300", i === step ? "w-5 bg-terracotta" : i < step ? "w-2 bg-ink-2" : "w-2 bg-rule-strong")} />
              ))}
            </span>
          </div>
        }
        right={
          !last && draft.overall > 0 ? (
            <button type="button" onClick={save} disabled={busy} className="h-11 px-3 text-[14.5px] font-semibold text-terracotta-deep disabled:opacity-50">
              {busy ? <Dots /> : "Save"}
            </button>
          ) : null
        }
      />

      <ScreenBody className="px-5">
        {restored && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-rule bg-ivory px-3.5 py-2.5 text-[13px] text-ink-2" role="status">
            <span>Picked up your unsaved draft.</span>
            <button
              type="button"
              className="font-medium text-ink underline underline-offset-2"
              onClick={() => {
                writeStored(target.visitId, null)
                setDraft(target.review ? draftFrom(target.review) : emptyReview(!!me?.preferences.defaultReviewsPublic))
                setDishes(target.dishes)
                setStep(0)
                setRestored(false)
              }}
            >
              Start over
            </button>
          </div>
        )}
        <AnimatePresence mode="wait" initial={false} custom={dir}>
          <motion.div
            key={step}
            custom={dir}
            initial={reduced ? { opacity: 0 } : { opacity: 0, x: 24 * dir }}
            animate={{ opacity: 1, x: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, x: -24 * dir }}
            transition={{ duration: 0.2, ease: [0.2, 0.8, 0.2, 1] }}
            className="pt-2 pb-8"
          >
            {step === 0 && (
              <RateStep
                place={target.placeName}
                value={draft.overall}
                onChange={(v) => {
                  const first = !draft.overall
                  set("overall", v)
                  haptic(6)
                  if (first) setTimeout(() => go(1), 380)
                }}
              />
            )}
            {step === 1 && <TriedStep dishes={dishes} setDishes={setDishes} suggestions={target.suggestions} orderAgain={draft.orderAgain} setOrderAgain={(v) => set("orderAgain", v)} editable={target.version != null} />}
            {step === 2 && <HowStep draft={draft} set={set} />}
            {step === 3 && <MemoryStep draft={draft} set={set} target={target} />}
            {step === 4 && <SaveStep draft={draft} dishes={dishes} set={set} />}
          </motion.div>
        </AnimatePresence>
      </ScreenBody>

      <ScreenFooter>
        {error && (
          <p className="mb-2 text-[13px] text-destructive" role="alert">
            {error}
          </p>
        )}
        <div className="flex gap-2.5">
          {step > 0 && (
            <Button variant="ghost" size="lg" onClick={() => go(step - 1)}>
              Back
            </Button>
          )}
          {last ? (
            <Button size="lg" className="flex-1" onClick={save} disabled={busy || !draft.overall}>
              {busy ? <Dots /> : "Save to journal"}
            </Button>
          ) : (
            <Button size="lg" variant={hasContent ? "default" : "outline"} className="flex-1" disabled={step === 0 && !draft.overall} onClick={() => go(step + 1)}>
              {step === 0 && !draft.overall ? "Tap a star to begin" : hasContent ? "Next" : "Skip"}
            </Button>
          )}
        </div>
      </ScreenFooter>
    </>
  )
}

function StepTitle({ children, hint }: { children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="mb-6">
      <h2 className="font-display text-[28px] leading-[1.1] tracking-[-0.02em]" style={{ fontVariationSettings: '"SOFT" 80, "WONK" 1' }}>
        {children}
      </h2>
      {hint && <p className="mt-2 text-[14px] text-ink-2">{hint}</p>}
    </div>
  )
}

function BigStars({ value, onChange, size = 46, label }: { value: number; onChange: (v: number) => void; size?: number; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex items-center justify-center">
      {[1, 2, 3, 4, 5].map((i) => (
        <button
          key={i}
          type="button"
          role="radio"
          aria-checked={value === i}
          aria-label={`${i} star${i > 1 ? "s" : ""}`}
          onClick={() => onChange(i)}
          className="grid place-items-center p-1.5 text-gold transition-transform active:scale-90"
        >
          <Star style={{ width: size, height: size }} strokeWidth={1.2} className={cn("transition-[fill,opacity,transform] duration-200", i <= value ? "scale-100 fill-current" : "opacity-30")} />
        </button>
      ))}
    </div>
  )
}

function RateStep({ place, value, onChange }: { place: string; value: number; onChange: (v: number) => void }) {
  return (
    <div className="pt-6 text-center">
      <StepTitle hint="One tap is enough to save. Everything after this is optional.">
        How was <span className="display-italic text-terracotta">{place}</span>?
      </StepTitle>
      <div className="mt-10">
        <BigStars value={value} onChange={onChange} label="Overall rating" />
        <p className="mt-4 h-6 font-display text-[19px] text-ink-2 italic" aria-live="polite">
          {WORDS[value]}
        </p>
      </div>
    </div>
  )
}

function focusIntoView(e: React.FocusEvent<HTMLElement>) {
  const el = e.currentTarget
  setTimeout(() => el.scrollIntoView({ block: "center", behavior: "smooth" }), 280)
}

function TriedStep({ dishes, setDishes, suggestions, orderAgain, setOrderAgain, editable }: { dishes: string[]; setDishes: (d: string[]) => void; suggestions: string[]; orderAgain: string | null; setOrderAgain: (v: string | null) => void; editable: boolean }) {
  const [text, setText] = useState("")
  const all = [...new Set([...suggestions, ...dishes])]
  const add = () => {
    const v = text.trim()
    if (v && !dishes.includes(v)) setDishes([...dishes, v])
    setText("")
  }
  return (
    <div>
      <StepTitle hint={editable ? "Tap what was on the table. It's saved with the visit." : "The visit is still syncing, so dishes can be added once it's online."}>What did you try?</StepTitle>
      {editable && (
        <>
          <div className="flex flex-wrap gap-2">
            {all.map((d) => {
              const on = dishes.includes(d)
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setDishes(on ? dishes.filter((x) => x !== d) : [...dishes, d])}
                  className={cn("press inline-flex h-10 items-center gap-1.5 rounded-full border px-4 text-[14px]", on ? "border-ink bg-ink text-paper" : "border-rule-strong text-ink-2")}
                >
                  {on && <Check className="size-3.5" />}
                  {d}
                </button>
              )
            })}
          </div>
          <form
            className="mt-3 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              add()
            }}
          >
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              onFocus={focusIntoView}
              placeholder="Something else…"
              maxLength={120}
              enterKeyHint="done"
              autoCapitalize="sentences"
              className="h-12 min-w-0 flex-1 rounded-xl border border-rule-strong bg-ivory px-4 text-[16px] outline-none placeholder:text-ink-3 focus:border-terracotta"
              aria-label="Add a dish"
            />
            <Button type="submit" variant="outline" size="icon-lg" aria-label="Add dish" disabled={!text.trim()}>
              <Plus />
            </Button>
          </form>
        </>
      )}
      {dishes.length > 0 && (
        <div className="mt-8">
          <div className="label-mono mb-2.5">Which would you order again?</div>
          <div className="flex flex-wrap gap-2">
            {dishes.map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={orderAgain === d}
                onClick={() => setOrderAgain(orderAgain === d ? null : d)}
                className={cn("press h-10 rounded-full border px-4 text-[14px]", orderAgain === d ? "border-transparent bg-terracotta text-primary-foreground" : "border-rule-strong text-ink-2")}
              >
                {d}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function HowStep({ draft, set }: { draft: ReviewDraft; set: <K extends keyof ReviewDraft>(k: K, v: ReviewDraft[K]) => void }) {
  const rows = [
    ["food", "Food"],
    ["value", "Value"],
    ["service", "Service"],
    ["ambience", "Ambience"],
  ] as const
  return (
    <div>
      <StepTitle hint="Rate any that stood out — leave the rest.">How was it?</StepTitle>
      <ul className="divide-y divide-rule rounded-2xl border border-rule bg-ivory">
        {rows.map(([k, label]) => (
          <li key={k} className="flex items-center justify-between gap-2 py-1 pr-1.5 pl-4">
            <span className="text-[15px] font-medium">{label}</span>
            <div role="radiogroup" aria-label={label} className="flex">
              {[1, 2, 3, 4, 5].map((i) => (
                <button
                  key={i}
                  type="button"
                  role="radio"
                  aria-checked={draft[k] === i}
                  aria-label={`${label}: ${i} of 5`}
                  onClick={() => {
                    haptic(4)
                    set(k, draft[k] === i ? null : i)
                  }}
                  className="grid size-10 place-items-center text-gold active:scale-90"
                >
                  <Star className={cn("size-[22px]", i <= (draft[k] ?? 0) ? "fill-current" : "opacity-30")} strokeWidth={1.4} />
                </button>
              ))}
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-8">
        <div className="label-mono mb-2.5">Would you recommend it?</div>
        <div className="flex gap-2">
          {(
            [
              [true, "Yes, go"],
              [false, "Not really"],
            ] as const
          ).map(([v, l]) => (
            <button
              key={l}
              type="button"
              aria-pressed={draft.wouldRecommend === v}
              onClick={() => set("wouldRecommend", draft.wouldRecommend === v ? null : v)}
              className={cn("press h-11 flex-1 rounded-full border text-[14.5px]", draft.wouldRecommend === v ? "border-ink bg-ink text-paper" : "border-rule-strong text-ink-2")}
            >
              {l}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

function MemoryStep({ draft, set, target }: { draft: ReviewDraft; set: <K extends keyof ReviewDraft>(k: K, v: ReviewDraft[K]) => void; target: ReviewTarget }) {
  const online = target.version != null
  const visit = useVisit(online ? target.visitId : undefined)
  const photos = visit.data?.photos ?? target.photos
  const upload = useUploadPhoto()
  const remove = useDeletePhoto()
  const file = useRef<HTMLInputElement>(null)
  const [more, setMore] = useState(!!(draft.surprise || draft.nextTime))
  return (
    <div>
      <StepTitle hint="A photo and a line or two — for you to find again later.">Capture the memory</StepTitle>

      <div className="grid grid-cols-3 gap-2">
        {photos.map((p) => (
          <div key={p.id} className="relative aspect-square overflow-hidden rounded-xl bg-paper-2">
            <img src={`/api/photos/${p.id}`} alt="Your food photo" className="size-full object-cover" />
            <button type="button" onClick={() => remove.mutate(p.id)} className="absolute top-1 right-1 grid size-9 place-items-center rounded-full bg-[rgb(12_18_30/0.5)] text-white" aria-label="Remove photo">
              <Trash2 className="size-4" />
            </button>
          </div>
        ))}
        {online && photos.length < 6 && (
          <button
            type="button"
            onClick={() => file.current?.click()}
            disabled={upload.isPending}
            className="press grid aspect-square place-items-center rounded-xl border border-dashed border-rule-strong text-ink-2"
          >
            <span className="flex flex-col items-center gap-1.5 text-[12.5px]">
              {upload.isPending ? <Dots /> : <Camera className="size-6" strokeWidth={1.5} />}
              {upload.isPending ? "Adding…" : "Add photo"}
            </span>
          </button>
        )}
      </div>
      <p className="mt-2 text-[12px] text-ink-3">{online ? "Photos are saved to the visit straight away and are always private." : "Photos can be added once this visit has synced."}</p>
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
            await upload.mutateAsync({ visitId: target.visitId, file: f })
          } catch (err) {
            toast.error((err as ApiError).message ?? "That photo couldn't be added.")
          }
        }}
      />

      <label htmlFor="rv-notes" className="label-mono mt-8 mb-2 block">
        Tasting notes
      </label>
      <textarea
        id="rv-notes"
        value={draft.notes ?? ""}
        onChange={(e) => set("notes", e.target.value || null)}
        onFocus={focusIntoView}
        rows={5}
        maxLength={4000}
        autoCapitalize="sentences"
        placeholder="The smell when it arrived, the texture, who you were with…"
        className="w-full rounded-xl border border-rule-strong bg-ivory px-4 py-3 font-display text-[17px] leading-relaxed outline-none placeholder:font-sans placeholder:text-[15px] placeholder:text-ink-3 focus:border-terracotta"
      />

      {!more ? (
        <button type="button" onClick={() => setMore(true)} className="mt-4 h-11 text-[14px] font-medium text-ink-2 underline decoration-rule-strong underline-offset-4">
          Answer a journal prompt
        </button>
      ) : (
        <div className="mt-6 space-y-5">
          {(
            [
              ["surprise", "What surprised you?", "How much the broth changed as it cooled"],
              ["nextTime", "Next time I'd try…", "The weekend brunch menu"],
            ] as const
          ).map(([k, label, ph]) => (
            <div key={k}>
              <label htmlFor={`rv-${k}`} className="mb-1.5 block text-[14.5px] font-medium">
                {label}
              </label>
              <input
                id={`rv-${k}`}
                value={draft[k] ?? ""}
                onChange={(e) => set(k, e.target.value || null)}
                onFocus={focusIntoView}
                maxLength={500}
                enterKeyHint="next"
                autoCapitalize="sentences"
                placeholder={ph}
                className="h-12 w-full rounded-xl border border-rule-strong bg-ivory px-4 text-[16px] outline-none placeholder:text-ink-3 focus:border-terracotta"
              />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function SaveStep({ draft, dishes, set }: { draft: ReviewDraft; dishes: string[]; set: <K extends keyof ReviewDraft>(k: K, v: ReviewDraft[K]) => void }) {
  return (
    <div>
      <StepTitle hint="Reviews start private. Sharing shows it on the restaurant's page for other travellers.">Keep it, or share it?</StepTitle>
      <VisibilityToggle value={draft.visibility} onChange={(v) => set("visibility", v)} />
      <div className="visa-page mt-6 rounded-2xl border border-rule px-5 py-4">
        <div className="flex items-center gap-1 text-gold" aria-label={`${draft.overall} of 5 stars`}>
          {[1, 2, 3, 4, 5].map((i) => (
            <Star key={i} className={cn("size-4", i <= draft.overall ? "fill-current" : "opacity-30")} />
          ))}
          <span className="ml-2 text-[13px] text-ink-2">{WORDS[draft.overall]}</span>
        </div>
        {dishes.length > 0 && <p className="mt-2 text-[14px] text-ink-2">{dishes.join(" · ")}</p>}
        {draft.notes && <p className="mt-2 line-clamp-3 font-display text-[16px] italic">“{draft.notes}”</p>}
      </div>
    </div>
  )
}

/** The review flow for an existing visit, as its own full-screen layer. */
export function ReviewScreen({ visit, suggestions = [], onClose }: { visit: Visit; suggestions?: string[]; onClose: () => void }) {
  const [open, setOpen] = useState(true)
  useEffect(() => {
    if (!open) {
      const t = setTimeout(onClose, 300)
      return () => clearTimeout(t)
    }
  }, [open, onClose])
  return (
    <Screen open={open} onOpenChange={setOpen} label={`Review of ${visit.placeName}`}>
      <ReviewFlow
        target={{
          visitId: visit.id,
          placeName: visit.placeName,
          restaurantId: visit.restaurant?.id ?? null,
          traditionSlug: visit.traditionSlug,
          visitedOn: visit.visitedOn,
          dishes: visit.dishes,
          version: visit.pending ? null : visit.version,
          review: visit.review,
          photos: visit.photos,
          suggestions,
        }}
        onCancel={() => setOpen(false)}
        onSaved={() => setOpen(false)}
      />
    </Screen>
  )
}
