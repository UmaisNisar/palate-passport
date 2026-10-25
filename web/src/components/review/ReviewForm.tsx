import { useState } from "react"
import { Eye, EyeOff, Star } from "lucide-react"
import { Textarea } from "@/components/ui/textarea"
import type { Review, ReviewInput } from "@/lib/types"
import { cn } from "@/lib/utils"

export function StarInput({ value, onChange, size = 30, label }: { value: number | null; onChange: (v: number | null) => void; size?: number; label: string }) {
  const [hover, setHover] = useState<number | null>(null)
  const shown = hover ?? value ?? 0
  const words = ["", "Not for me", "It was fine", "Good", "Really good", "Unforgettable"]
  return (
    <div className="flex items-center gap-3">
      <div role="radiogroup" aria-label={label} className="flex items-center" onMouseLeave={() => setHover(null)}>
        {[1, 2, 3, 4, 5].map((i) => (
          <button
            key={i}
            type="button"
            role="radio"
            aria-checked={value === i}
            aria-label={`${i} star${i > 1 ? "s" : ""}`}
            onMouseEnter={() => setHover(i)}
            onClick={() => onChange(value === i ? null : i)}
            className="grid place-items-center p-1 text-gold transition-transform active:scale-90"
          >
            <Star style={{ width: size, height: size }} strokeWidth={1.4} className={cn("transition-[fill,opacity]", i <= shown ? "fill-current" : "opacity-35")} />
          </button>
        ))}
      </div>
      {size >= 24 && <span className="min-w-[7.5rem] text-[13px] text-ink-2">{words[shown]}</span>}
    </div>
  )
}

export type ReviewDraft = ReviewInput

export function emptyReview(isPublic: boolean, overall = 0): ReviewDraft {
  return {
    overall, food: null, value: null, ambience: null, service: null, notes: null, surprise: null,
    orderAgain: null, wouldRecommend: null, nextTime: null, visibility: isPublic ? "public" : "private", version: null,
  }
}

export function draftFrom(r: Review): ReviewDraft {
  return { ...r, version: r.version }
}

const PROMPTS: { key: "surprise" | "orderAgain" | "nextTime"; label: string; placeholder: string }[] = [
  { key: "orderAgain", label: "Which dish would you order again?", placeholder: "The lamb khinkali, without question" },
  { key: "surprise", label: "What surprised you?", placeholder: "How much the broth changed as it cooled" },
  { key: "nextTime", label: "Next time I'd try…", placeholder: "The weekend brunch menu" },
]

/**
 * A journal entry, not a form to complete: only the star rating is needed, everything else
 * is an invitation. Visibility is always visible and defaults to private.
 */
export function ReviewForm({ draft, onChange, errors }: { draft: ReviewDraft; onChange: (d: ReviewDraft) => void; errors?: Record<string, string> }) {
  const set = <K extends keyof ReviewDraft>(k: K, v: ReviewDraft[K]) => onChange({ ...draft, [k]: v })
  const [showMore, setShowMore] = useState(() => PROMPTS.some((p) => !!draft[p.key]) || draft.wouldRecommend !== null)
  const [showDetail, setShowDetail] = useState(() => [draft.food, draft.value, draft.ambience, draft.service].some((x) => x !== null))

  return (
    <div className="space-y-7">
      <section>
        <div className="label-mono mb-2">Overall</div>
        <StarInput value={draft.overall || null} onChange={(v) => set("overall", v ?? 0)} label="Overall rating" />
        {errors?.overall && <p className="mt-1 text-[13px] text-destructive">{errors.overall}</p>}
      </section>

      <section>
        {!showDetail ? (
          <button type="button" className="text-[13.5px] font-medium text-ink-2 underline decoration-rule-strong underline-offset-4 hover:text-ink" onClick={() => setShowDetail(true)}>
            Rate food, value, ambience and service
          </button>
        ) : (
          <div className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
            {(
              [
                ["food", "Food"],
                ["value", "Value for money"],
                ["ambience", "Ambience"],
                ["service", "Service"],
              ] as const
            ).map(([k, label]) => (
              <div key={k}>
                <div className="mb-0.5 text-[13px] text-ink-2">{label}</div>
                <StarInput value={draft[k]} onChange={(v) => set(k, v)} size={20} label={label} />
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <label htmlFor="notes" className="label-mono mb-2 block">
          Tasting notes
        </label>
        <Textarea
          id="notes"
          value={draft.notes ?? ""}
          onChange={(e) => set("notes", e.target.value)}
          placeholder="The smell when it arrived, the texture, who you were with…"
          className="min-h-[120px] rounded-lg border-rule-strong bg-ivory text-[15px] leading-relaxed"
          maxLength={4000}
        />
      </section>

      <section className="space-y-4">
        {!showMore ? (
          <button type="button" className="text-[13.5px] font-medium text-ink-2 underline decoration-rule-strong underline-offset-4 hover:text-ink" onClick={() => setShowMore(true)}>
            Answer a few journal prompts
          </button>
        ) : (
          <>
            {PROMPTS.map((p) => (
              <div key={p.key}>
                <label htmlFor={p.key} className="mb-1 block text-[14px] font-medium">
                  {p.label}
                </label>
                <input
                  id={p.key}
                  value={draft[p.key] ?? ""}
                  onChange={(e) => set(p.key, e.target.value)}
                  placeholder={p.placeholder}
                  maxLength={500}
                  className="h-11 w-full rounded-lg border border-rule-strong bg-ivory px-3 text-[15px] outline-none placeholder:text-ink-3 focus-visible:border-terracotta"
                />
              </div>
            ))}
            <div>
              <div className="mb-1.5 text-[14px] font-medium">Would you recommend it?</div>
              <div className="flex gap-2">
                {(
                  [
                    [true, "Yes"],
                    [false, "Not really"],
                  ] as const
                ).map(([v, l]) => (
                  <button
                    key={l}
                    type="button"
                    aria-pressed={draft.wouldRecommend === v}
                    onClick={() => set("wouldRecommend", draft.wouldRecommend === v ? null : v)}
                    className={cn(
                      "h-9 rounded-full border px-4 text-[13.5px] transition-colors",
                      draft.wouldRecommend === v ? "border-ink bg-ink text-paper" : "border-rule-strong text-ink-2 hover:border-ink/40",
                    )}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
      </section>

      <VisibilityToggle value={draft.visibility} onChange={(v) => set("visibility", v)} />
    </div>
  )
}

export function VisibilityToggle({ value, onChange }: { value: "public" | "private"; onChange: (v: "public" | "private") => void }) {
  return (
    <fieldset className="rounded-xl border border-rule p-1.5">
      <legend className="sr-only">Who can see this review</legend>
      <div className="grid grid-cols-2 gap-1.5">
        {(
          [
            ["private", EyeOff, "Private", "Only you, on your devices"],
            ["public", Eye, "Public", "Shown on the restaurant page"],
          ] as const
        ).map(([v, Icon, title, sub]) => (
          <label
            key={v}
            className={cn(
              "flex cursor-pointer items-start gap-2.5 rounded-lg p-3 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-terracotta",
              value === v ? "bg-ivory ring-1 ring-rule-strong" : "hover:bg-paper-2/60",
            )}
          >
            <input type="radio" name="visibility" value={v} checked={value === v} onChange={() => onChange(v)} className="sr-only" />
            <Icon className={cn("mt-0.5 size-4 shrink-0", value === v ? (v === "public" ? "text-terracotta" : "text-ink") : "text-ink-3")} />
            <span>
              <span className="block text-[14px] font-medium">{title}</span>
              <span className="block text-[12.5px] text-ink-3">{sub}</span>
            </span>
          </label>
        ))}
      </div>
      {value === "public" && (
        <p className="px-2 pt-2 pb-1 text-[12.5px] text-ink-2">
          Your display name, ratings, dishes and notes will be visible to anyone viewing this restaurant. Photos always stay private.
        </p>
      )}
    </fieldset>
  )
}
