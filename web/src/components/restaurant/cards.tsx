import { Link } from "react-router"
import { motion } from "motion/react"
import { Bookmark, BookmarkCheck, MapPin, Sparkles } from "lucide-react"
import { CuisineChip, OpenBadge, Stars } from "@/components/bits"
import { Stamp, regionInk } from "@/components/stamp/Stamp"
import { Motif } from "@/components/stamp/motifs"
import { Button } from "@/components/ui/button"
import { distance, price, walkTime } from "@/lib/format"
import { useCatalog, useToggleSave } from "@/lib/queries"
import type { RestaurantCard } from "@/lib/types"
import { cn } from "@/lib/utils"
import { useStamp } from "@/components/stamp/StampFlow"

export function SaveButton({ card, className, variant = "icon" }: { card: Pick<RestaurantCard, "id" | "saved" | "name">; className?: string; variant?: "icon" | "full" }) {
  const toggle = useToggleSave()
  const saved = toggle.isPending ? !!toggle.variables?.saved : card.saved
  const Icon = saved ? BookmarkCheck : Bookmark
  const onClick = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    toggle.mutate({ id: card.id, saved: !saved })
  }
  if (variant === "full")
    return (
      <Button variant="outline" onClick={onClick} aria-pressed={saved} className={className}>
        <Icon className={cn(saved && "fill-gold/25 text-gold")} />
        {saved ? "Saved" : "Save for later"}
      </Button>
    )
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={saved}
      aria-label={saved ? `Remove ${card.name} from saved` : `Save ${card.name} for later`}
      className={cn("grid size-10 shrink-0 place-items-center rounded-full text-ink-2 transition-colors hover:bg-paper-2 hover:text-ink", saved && "text-gold", className)}
    >
      <Icon className={cn("size-[18px]", saved && "fill-gold/25")} />
    </button>
  )
}

function Meta({ card }: { card: RestaurantCard }) {
  const parts = [card.neighbourhood, distance(card.distanceKm), price(card.price)].filter(Boolean)
  return <div className="text-[13px] text-ink-2">{parts.join(" · ")}</div>
}

function PrimaryStamp({ card, size }: { card: RestaurantCard; size: number }) {
  const { data: cat } = useCatalog()
  const tag = card.cuisines[0]
  const t = tag ? cat?.bySlug.get(tag.slug) : undefined
  if (!t) return <div style={{ width: size, height: size }} className="shrink-0 rounded-full border border-dashed border-rule-strong" aria-hidden />
  const stamped = card.stampedSlugs.includes(t.slug)
  return <Stamp word={t.stampWord} motif={t.motif} region={t.region} variant={stamped ? "inked" : "blank"} rotation={stamped ? -8 : 0} size={size} />
}

/** The list row used across Explore and search results. */
export function RestaurantRow({ card, onHover, active }: { card: RestaurantCard; onHover?: (id: string | null) => void; active?: boolean }) {
  return (
    <div
      onMouseEnter={() => onHover?.(card.id)}
      onMouseLeave={() => onHover?.(null)}
      className={cn(
        "group relative flex gap-4 border-b border-rule px-1 py-4 transition-colors last:border-b-0 sm:gap-5",
        active ? "bg-paper-2/70" : "hover:bg-paper-2/45",
      )}
    >
      <div className="pt-0.5">
        <PrimaryStamp card={card} size={58} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2">
          <h3 className="display-sm line-clamp-2 min-w-0 flex-1 group-hover:text-terracotta-deep">
            <Link to={`/r/${card.id}`} className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-terracotta">
              {card.name}
            </Link>
          </h3>
          {card.source === "curated" && (
            <span className="mt-0.5 inline-flex shrink-0 items-center gap-1 text-[11px] font-medium tracking-wide text-gold uppercase">
              <Sparkles className="size-3" /> Pick
            </span>
          )}
        </div>
        <Meta card={card} />
        <div className="mt-2 flex flex-wrap gap-1.5">
          {card.cuisines.slice(0, 3).map((c) => (
            <CuisineChip key={c.slug} tag={c} stamped={card.stampedSlugs.includes(c.slug)} />
          ))}
          {card.halal && <span className="inline-flex h-6 items-center rounded-full border border-sage/45 px-2.5 text-[12px] font-medium text-sage">Listed halal</span>}
        </div>
        {card.editorialOrder && (
          <p className="mt-2 text-[13.5px] text-ink">
            <span className="label-mono mr-2">Order</span>
            {card.editorialOrder}
          </p>
        )}
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
          <OpenBadge card={card} />
          {card.community && <Stars value={card.community.average} size={12} label={`Members rate it ${card.community.average} of 5`} />}
          {card.reasons[0] && <span className="text-[12.5px] text-ink-3 italic">{card.reasons[0]}</span>}
        </div>
      </div>
      <SaveButton card={card} className="relative z-10 -mt-1 -mr-1" />
    </div>
  )
}

/** A postcard for horizontal rails: region-ink band, motif, essentials. */
export function RestaurantPostcard({ card, index = 0 }: { card: RestaurantCard; index?: number }) {
  const { data: cat } = useCatalog()
  const tag = card.cuisines[0]
  const t = tag ? cat?.bySlug.get(tag.slug) : undefined
  const ink = regionInk(tag?.region ?? "europe")
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(index, 6) * 0.04, duration: 0.4 }}>
      <div className="lift surface group relative flex h-[244px] w-[232px] shrink-0 flex-col overflow-hidden sm:w-[248px] xl:w-auto">
        <div className="relative h-[92px] overflow-hidden" style={{ background: `color-mix(in srgb, ${ink} 13%, var(--ivory))` }}>
          <div className="guilloche absolute inset-0 opacity-70" />
          <Motif name={t?.motif ?? "bowl"} className="absolute -right-3 -bottom-5 size-[108px] opacity-[0.22] transition-transform duration-500 group-hover:-rotate-6" />
          <div className="absolute top-3 left-4 label-mono" style={{ color: ink }}>
            {t?.origin.split(",").pop()?.trim() ?? tag?.name}
          </div>
          <SaveButton card={card} className="absolute top-1.5 right-1.5 z-10 size-9 bg-ivory/70 backdrop-blur-sm" />
        </div>
        <div className="flex flex-1 flex-col px-4 pt-3 pb-4">
          <div className="text-[12.5px] font-medium" style={{ color: ink }}>
            {tag?.name}
          </div>
          <h3 className="display-sm mt-0.5 line-clamp-2">
            <Link to={`/r/${card.id}`} className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-terracotta">
              {card.name}
            </Link>
          </h3>
          <div className="mt-auto flex items-center justify-between gap-2 text-[12.5px] text-ink-2">
            <span className="inline-flex items-center gap-1 truncate">
              <MapPin className="size-3.5 shrink-0" />
              {[distance(card.distanceKm), card.neighbourhood].filter(Boolean).join(" · ")}
            </span>
            {card.stampedSlugs.length > 0 && <span className="shrink-0 text-gold">Stamped</span>}
          </div>
        </div>
      </div>
    </motion.div>
  )
}

/** The hero recommendation: one place, with its reasons spelled out. */
export function RestaurantFeature({ card, eyebrow = "Next stamp" }: { card: RestaurantCard; eyebrow?: string }) {
  const { data: cat } = useCatalog()
  const stamp = useStamp()
  const tag = card.cuisines[0]
  const t = tag ? cat?.bySlug.get(tag.slug) : undefined
  const walk = walkTime(card.distanceKm)
  return (
    <article className="surface relative overflow-hidden">
      <div className="guilloche pointer-events-none absolute inset-0 opacity-60" aria-hidden />
      <div className="relative grid gap-6 p-5 sm:p-7 md:grid-cols-[1fr_auto] md:items-center">
        <div className="min-w-0">
          <div className="label-mono mb-3 text-terracotta">{eyebrow}</div>
          {t && (
            <div className="mb-1 text-[14px] font-medium" style={{ color: regionInk(t.region) }}>
              {t.name} <span className="text-ink-3">· {t.origin}</span>
            </div>
          )}
          <Link to={`/r/${card.id}`} className="block">
            <h2 className="display-lg hover:text-terracotta-deep">{card.name}</h2>
          </Link>
          <div className="mt-2 text-[14px] text-ink-2">
            {[card.address, distance(card.distanceKm), walk, price(card.price)].filter(Boolean).join(" · ")}
          </div>
          {card.editorialOrder && (
            <p className="mt-4 max-w-[56ch] text-[15px]">
              <span className="label-mono mr-2">Order</span>
              {card.editorialOrder}
            </p>
          )}
          {card.reasons.length > 0 && (
            <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1.5 text-[13px] text-ink-2" aria-label="Why we suggest it">
              {card.reasons.map((r) => (
                <li key={r} className="flex items-center gap-1.5">
                  <span className="size-1 rounded-full bg-gold" aria-hidden />
                  {r}
                </li>
              ))}
            </ul>
          )}
          <div className="mt-6 flex flex-wrap items-center gap-2.5">
            <Button asChild>
              <Link to={`/r/${card.id}`}>See the place</Link>
            </Button>
            <Button variant="outline" onClick={() => stamp.open({ restaurant: card })}>
              I ate here
            </Button>
            <OpenBadge card={card} className="ml-1" />
          </div>
        </div>
        {t && (
          <div className="hidden justify-self-center md:block">
            <Stamp word={t.stampWord} motif={t.motif} region={t.region} variant="blank" size={168} />
          </div>
        )}
      </div>
    </article>
  )
}
