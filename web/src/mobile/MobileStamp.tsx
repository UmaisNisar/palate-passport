import { useEffect, useState, type ReactNode } from "react"
import { AnimatePresence, motion } from "motion/react"
import { Check, MapPin, Plus, Star } from "lucide-react"
import { Dots } from "@/components/bits"
import { Stamp, regionInk } from "@/components/stamp/Stamp"
import { CuisinePicker, RestaurantPicker, StampImpression, useStampSession, type StampTarget } from "@/components/stamp/StampFlow"
import { Button } from "@/components/ui/button"
import { formatDay } from "@/lib/format"
import { useReducedMotion } from "@/lib/hooks"
import { todayIso } from "@/lib/location"
import { cn } from "@/lib/utils"
import { CloseButton, HoldToStamp, Screen, ScreenBody, ScreenFooter, ScreenHeader } from "./kit"
import { ReviewFlow } from "./ReviewFlow"

/**
 * Stamping on a phone: a full page of the passport. Confirm where, what and when, then press and
 * hold — the stamp comes down, the progress ticks over, and a review is one tap away.
 */
export function MobileStampScreen({ target, onClose }: { target: StampTarget; onClose: () => void }) {
  const [open, setOpen] = useState(true)
  const close = () => setOpen(false)
  useEffect(() => {
    if (!open) {
      const t = setTimeout(onClose, 320)
      return () => clearTimeout(t)
    }
  }, [open, onClose])

  const s = useStampSession(target, close)
  const { tradition, step } = s
  const label = step === "confirm" ? (s.alreadyStamped ? "Log another visit" : "Stamp your passport") : step === "review" ? "Write about it" : "Stamped"

  return (
    <Screen open={open} onOpenChange={(o) => !o && !s.create.isPending && close()} label={label} className="bg-paper">
      {step === "review" && s.savedVisit ? (
        <ReviewFlow
          target={{
            visitId: s.visitId,
            placeName: s.savedVisit.placeName,
            restaurantId: s.savedVisit.restaurant?.id ?? null,
            traditionSlug: s.savedVisit.traditionSlug,
            visitedOn: s.savedVisit.visitedOn,
            dishes: s.savedVisit.dishes,
            version: s.savedVisit.version,
            review: null,
            photos: [],
            suggestions: s.suggestions,
          }}
          startOverall={s.review.overall || undefined}
          onCancel={close}
          onSaved={close}
        />
      ) : step === "confirm" ? (
        <Confirm s={s} close={close} />
      ) : (
        tradition && (
          <>
            <ScreenHeader left={<CloseButton onClick={close} />} />
            <ScreenBody className="px-5">
              <Stamped s={s} />
            </ScreenBody>
            <ScreenFooter>
              <div className="flex gap-2.5">
                <Button variant="outline" size="lg" className="flex-1" onClick={close}>
                  Done
                </Button>
                <Button size="lg" className="flex-1" onClick={() => s.setStep("review")} disabled={s.queued || !s.savedVisit}>
                  Write it up
                </Button>
              </div>
            </ScreenFooter>
          </>
        )
      )}
    </Screen>
  )
}

type Session = ReturnType<typeof useStampSession>

function Confirm({ s, close }: { s: Session; close: () => void }) {
  const reduced = useReducedMotion()
  const { tradition, entry, restaurant, placeName, picking } = s
  const ink = tradition ? regionInk(tradition.region) : "var(--ink-3)"
  const custom = s.date !== todayIso() && s.date !== s.yesterday

  if (picking)
    return (
      <>
        <ScreenHeader
          left={<CloseButton back onClick={() => (restaurant || placeName ? s.setPicking(null) : close())} label="Back" />}
          title={<span className="label-mono">{picking === "restaurant" ? "Where did you eat?" : "Which cuisine was it?"}</span>}
        />
        <ScreenBody className="px-4 pb-6">
          {picking === "restaurant" ? (
            <RestaurantPicker
              lat={s.loc.lat}
              lng={s.loc.lng}
              listClassName="h-[min(52dvh,420px)]"
              onPick={(r) => {
                s.setRestaurant(r)
                s.setPlaceName("")
                if (r.cuisines[0] && !r.cuisines.some((c) => c.slug === s.slug)) s.setSlug(r.cuisines[0].slug)
                s.setPicking(null)
              }}
              onCustom={(name) => {
                s.setRestaurant(null)
                s.setPlaceName(name)
                s.setPicking(s.slug ? null : "cuisine")
              }}
            />
          ) : (
            <CuisinePicker
              listClassName="h-[min(56dvh,460px)]"
              preferred={restaurant?.cuisines.map((c) => c.slug)}
              onPick={(slug) => {
                s.setSlug(slug)
                s.setPicking(null)
              }}
            />
          )}
        </ScreenBody>
      </>
    )

  return (
    <>
      <ScreenHeader left={<CloseButton onClick={close} />} title={<span className="label-mono">{s.alreadyStamped ? "Another visit" : "Stamp your passport"}</span>} />
      <ScreenBody className="px-5">
        <div className="flex flex-col items-center pt-1 pb-6 text-center">
          <motion.div
            animate={s.create.isPending && !reduced ? { scale: 1.08, y: -4 } : { scale: 1, y: 0 }}
            transition={{ type: "spring", stiffness: 300, damping: 18 }}
          >
            {tradition ? (
              <Stamp word={tradition.stampWord} motif={tradition.motif} region={tradition.region} variant={entry ? "inked" : "blank"} date={entry?.firstExperiencedOn} rotation={entry?.rotation} size={148} />
            ) : (
              <div className="size-[148px] rounded-full border border-dashed border-rule-strong" />
            )}
          </motion.div>
          {tradition && (
            <div className="mt-4 font-mono text-[11px] font-medium tracking-[0.12em] uppercase" style={{ color: ink }}>
              {tradition.name} · {tradition.origin}
            </div>
          )}
          <h2 className="mt-1 font-display text-[26px] leading-tight">{restaurant?.name ?? placeName}</h2>
          <p className="mt-1.5 max-w-[34ch] text-[13.5px] text-ink-2">
            {entry ? `First stamped ${formatDay(entry.firstExperiencedOn)}. This visit joins that page.` : "Stamps are for meals you've actually eaten."}
          </p>
        </div>

        <ul className="divide-y divide-rule overflow-hidden rounded-2xl border border-rule bg-ivory">
          <Row label="Where">
            <button type="button" onClick={() => s.setPicking("restaurant")} className="flex min-h-11 w-full items-center gap-2 text-left">
              <MapPin className="size-4 shrink-0 text-ink-3" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-medium">{restaurant?.name ?? placeName}</span>
                <span className="block truncate text-[12.5px] text-ink-3">{restaurant ? (restaurant.neighbourhood ?? "From the directory") : "Not in the directory — saved by name"}</span>
              </span>
              <span className="text-[13.5px] font-medium text-terracotta-deep">Change</span>
            </button>
          </Row>
          <Row label="Cuisine">
            <div className="scroll-x -mx-4 flex gap-2 overflow-x-auto px-4 pb-0.5">
              {(restaurant?.cuisines.length ? restaurant.cuisines : tradition ? [{ slug: tradition.slug, name: tradition.name, region: tradition.region }] : []).map((c) => (
                <button
                  key={c.slug}
                  type="button"
                  aria-pressed={s.slug === c.slug}
                  onClick={() => s.setSlug(c.slug)}
                  className="press h-10 shrink-0 rounded-full border px-4 text-[14px] font-medium"
                  style={s.slug === c.slug ? { background: regionInk(c.region), borderColor: regionInk(c.region), color: "var(--ivory)" } : { borderColor: "var(--rule-strong)", color: regionInk(c.region) }}
                >
                  {c.name}
                </button>
              ))}
              <button type="button" onClick={() => s.setPicking("cuisine")} className="h-10 shrink-0 px-2 text-[13.5px] text-ink-2 underline decoration-rule-strong underline-offset-4">
                Something else
              </button>
            </div>
          </Row>
          <Row label="When">
            <div className="flex flex-wrap gap-2">
              {[
                [todayIso(), "Today"],
                [s.yesterday, "Yesterday"],
              ].map(([d, l]) => (
                <Pill key={d} on={s.date === d} onClick={() => s.setDate(d)}>
                  {l}
                </Pill>
              ))}
              <label className={cn("press relative inline-flex h-10 items-center rounded-full border px-4 text-[14px]", custom ? "border-ink bg-ink text-paper" : "border-rule-strong text-ink-2")}>
                {custom ? formatDay(s.date) : "Earlier…"}
                <input
                  type="date"
                  value={s.date}
                  max={todayIso()}
                  min="1950-01-01"
                  onChange={(e) => e.target.value && s.setDate(e.target.value)}
                  className="absolute inset-0 opacity-0"
                  aria-label="Pick the visit date"
                />
              </label>
            </div>
          </Row>
          <Row label="What you had" hint="Optional">
            <div className="flex flex-wrap gap-2">
              {[...new Set([...s.suggestions, ...s.dishes])].map((d) => {
                const on = s.dishes.includes(d)
                return (
                  <Pill key={d} on={on} onClick={() => s.setDishes((xs) => (xs.includes(d) ? xs.filter((x) => x !== d) : [...xs, d]))}>
                    {on && <Check className="size-3.5" />}
                    {d}
                  </Pill>
                )
              })}
            </div>
            <form
              className="mt-2.5 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                const v = s.customDish.trim()
                if (v && !s.dishes.includes(v)) s.setDishes((xs) => [...xs, v])
                s.setCustomDish("")
              }}
            >
              <input
                value={s.customDish}
                onChange={(e) => s.setCustomDish(e.target.value)}
                onFocus={(e) => {
                  const el = e.currentTarget
                  setTimeout(() => el.scrollIntoView({ block: "center", behavior: "smooth" }), 280)
                }}
                placeholder="Add a dish"
                maxLength={120}
                enterKeyHint="done"
                className="h-11 min-w-0 flex-1 rounded-xl border border-rule-strong bg-paper px-3.5 text-[16px] outline-none placeholder:text-ink-3 focus:border-terracotta"
              />
              <Button type="submit" variant="outline" size="icon" className="size-11" aria-label="Add dish" disabled={!s.customDish.trim()}>
                <Plus />
              </Button>
            </form>
          </Row>
        </ul>
        <div className="h-6" />
      </ScreenBody>
      <ScreenFooter>
        {s.error && (
          <p className="mb-2 text-[13px] text-destructive" role="alert">
            {s.error}
          </p>
        )}
        <HoldToStamp onConfirm={s.press} disabled={!s.canSubmit} busy={s.create.isPending} ink={tradition ? regionInk(tradition.region) : undefined}>
          {s.create.isPending ? <Dots /> : s.alreadyStamped ? "Hold to add this visit" : "Press and hold to stamp"}
        </HoldToStamp>
        <p className="mt-2 text-center text-[11.5px] text-ink-3">You can undo for a few seconds after.</p>
      </ScreenFooter>
    </>
  )
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <li className="px-4 py-3.5">
      <div className="mb-2 flex items-baseline justify-between">
        <span className="label-mono">{label}</span>
        {hint && <span className="text-[12px] text-ink-3">{hint}</span>}
      </div>
      {children}
    </li>
  )
}

function Pill({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn("press inline-flex h-10 items-center gap-1.5 rounded-full border px-4 text-[14px]", on ? "border-ink bg-ink text-paper" : "border-rule-strong text-ink-2")}
    >
      {children}
    </button>
  )
}

function Stamped({ s }: { s: Session }) {
  const reduced = useReducedMotion()
  const t = s.tradition!
  const total = s.passport?.total ?? s.cat?.traditions.length ?? 90
  const now = s.passport?.stamped ?? 0
  const before = s.newStamp ? Math.max(0, (s.stampedBefore ?? now - 1)) : now
  return (
    <div className="flex flex-col items-center pt-2 pb-6 text-center">
      <StampImpression tradition={t} date={s.entry?.firstExperiencedOn ?? s.date} rotation={s.entry?.rotation ?? -7} fresh={s.newStamp} pending={s.queued} />
      <motion.h2
        initial={reduced ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: s.newStamp ? 0.45 : 0.1 }}
        className="mt-3 font-display text-[34px] leading-none tracking-[-0.02em]"
        style={{ fontVariationSettings: '"SOFT" 90, "WONK" 1' }}
      >
        {s.queued ? "Saved on this device" : s.newStamp ? "Stamped." : "Visit logged."}
      </motion.h2>

      {s.newStamp && !s.queued && (
        <div className="mt-5 w-full max-w-[280px]" aria-label={`Stamp ${now} of ${total}`}>
          <div className="flex items-baseline justify-between text-[12.5px] text-ink-2">
            <span className="label-mono">Your passport</span>
            <span className="tabular">
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.span key={now} initial={reduced ? false : { y: 10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.6 }} className="inline-block font-medium text-ink">
                  {now}
                </motion.span>
              </AnimatePresence>{" "}
              of {total}
            </span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-paper-2">
            <motion.div
              className="h-full rounded-full"
              style={{ background: regionInk(t.region) }}
              initial={{ width: `${(before / total) * 100}%` }}
              animate={{ width: `${(now / total) * 100}%` }}
              transition={{ delay: reduced ? 0 : 0.6, duration: reduced ? 0 : 0.8, ease: [0.2, 0.8, 0.2, 1] }}
            />
          </div>
        </div>
      )}

      <p className="mt-4 max-w-[30ch] text-[14.5px] text-ink-2">
        {s.queued
          ? "It will sync to your account as soon as you're back online."
          : s.newStamp
            ? `${t.name} is now part of your passport.`
            : `Visit ${s.entry?.visitCount ?? ""} on your ${t.name} page.`}
      </p>
      <button type="button" onClick={s.undo} disabled={s.del.isPending} className="mt-1 h-11 px-3 text-[13.5px] text-ink-3 underline decoration-rule-strong underline-offset-4">
        {s.del.isPending ? "Undoing…" : "Undo — I didn't eat here"}
      </button>

      {!s.queued && s.savedVisit && (
        <div className="mt-5 w-full max-w-sm border-t border-rule pt-5">
          <div className="text-[14px] font-medium">Rate it while it's fresh</div>
          <div role="radiogroup" aria-label="Overall rating" className="mt-2 flex justify-center">
            {[1, 2, 3, 4, 5].map((i) => (
              <button
                key={i}
                type="button"
                role="radio"
                aria-checked={s.review.overall === i}
                aria-label={`${i} star${i > 1 ? "s" : ""}`}
                onClick={() => {
                  s.setReview({ ...s.review, overall: i })
                  setTimeout(() => s.setStep("review"), 260)
                }}
                className="grid size-12 place-items-center text-gold active:scale-90"
              >
                <Star className={cn("size-8", i <= s.review.overall ? "fill-current" : "opacity-30")} strokeWidth={1.3} />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
