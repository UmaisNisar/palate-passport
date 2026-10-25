import { Link } from "react-router"
import { Bookmark, BookmarkCheck, Check, Sparkles, Star } from "lucide-react"
import { regionInk } from "@/components/stamp/Stamp"
import { distance, price, walkTime } from "@/lib/format"
import { haptic } from "@/lib/hooks"
import { useToggleSave } from "@/lib/queries"
import type { RestaurantCard } from "@/lib/types"
import { cn } from "@/lib/utils"
import { PhotoFrame, useCuisinePhoto } from "./kit"

export function useSaveToggle(card: Pick<RestaurantCard, "id" | "saved">) {
  const toggle = useToggleSave()
  const saved = toggle.isPending ? !!toggle.variables?.saved : card.saved
  return {
    saved,
    flip: (e?: React.MouseEvent) => {
      e?.preventDefault()
      e?.stopPropagation()
      haptic(8)
      toggle.mutate({ id: card.id, saved: !saved })
    },
  }
}

/** Bookmark that sits on a photo. */
export function PhotoSave({ card, className }: { card: RestaurantCard; className?: string }) {
  const { saved, flip } = useSaveToggle(card)
  const Icon = saved ? BookmarkCheck : Bookmark
  return (
    <button
      type="button"
      onClick={flip}
      aria-pressed={saved}
      aria-label={saved ? `Remove ${card.name} from saved` : `Save ${card.name} for later`}
      className={cn("press absolute z-10 grid size-11 place-items-center rounded-full", className)}
    >
      <span className={cn("grid size-9 place-items-center rounded-full backdrop-blur-md transition-colors", saved ? "bg-gold text-[#1b1406]" : "bg-[rgb(12_18_30/0.42)] text-[#f6f1e6]")}>
        <Icon className={cn("size-[17px]", saved && "fill-current")} strokeWidth={1.8} />
      </span>
    </button>
  )
}

/** Small status marks shown over a card photo: stamped, visited. */
function Marks({ card }: { card: RestaurantCard }) {
  const primary = card.cuisines[0]
  const stamped = !!primary && card.stampedSlugs.includes(primary.slug)
  if (!card.visitCount && !stamped) return null
  return (
    <span className="absolute bottom-2.5 left-2.5 inline-flex h-6 items-center gap-1 rounded-full bg-[rgb(246_241_230/0.92)] px-2 text-[11px] font-medium text-[#152034]">
      <Check className="size-3" strokeWidth={2.4} />
      {card.visitCount ? (card.visitCount > 1 ? `Visited ${card.visitCount}×` : "Visited") : "Stamped"}
    </span>
  )
}

function Rating({ card, className }: { card: RestaurantCard; className?: string }) {
  if (!card.community) return null
  return (
    <span className={cn("inline-flex items-center gap-0.5 text-gold", className)} aria-label={`Members rate it ${card.community.average} of 5 from ${card.community.count} public reviews`}>
      <Star className="size-3 fill-current" />
      <span className="tabular">{card.community.average}</span>
      <span className="text-ink-3">({card.community.count})</span>
    </span>
  )
}

/** A portrait card for horizontal rails; sized so the next one peeks in. */
export function RailCard({ card, eager }: { card: RestaurantCard; eager?: boolean }) {
  const tag = card.cuisines[0]
  const { photo, tradition } = useCuisinePhoto(tag?.slug, card.id)
  const ink = regionInk(tag?.region ?? "europe")
  const isNew = !!tag && !card.stampedSlugs.includes(tag.slug)
  return (
    <article className="relative w-[min(68vw,264px)] shrink-0 snap-start">
      <Link to={`/r/${card.id}`} className="press block" aria-label={`${card.name}, ${[tag?.name, distance(card.distanceKm)].filter(Boolean).join(", ")}`}>
        <PhotoFrame photo={photo} tradition={tradition} eager={eager} className="aspect-[4/3.3] rounded-[14px]">
          <Marks card={card} />
        </PhotoFrame>
        <div className="pt-2.5">
          <div className="flex items-center gap-1.5 font-mono text-[10.5px] font-medium tracking-[0.1em] uppercase" style={{ color: ink }}>
            <span className="truncate">{tag?.name}</span>
            {card.source === "curated" && <Sparkles className="size-3 shrink-0 text-gold" aria-label="Editor's pick" />}
          </div>
          <h3 className="mt-0.5 line-clamp-2 font-display text-[18px] leading-[1.18]">{card.name}</h3>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[12.5px] text-ink-2">
            <span>{[distance(card.distanceKm), price(card.price)].filter(Boolean).join(" · ") || card.neighbourhood}</span>
            <Rating card={card} />
            {isNew && !card.community && <span className="text-[12px] text-terracotta-deep">New stamp</span>}
          </div>
        </div>
      </Link>
      <PhotoSave card={card} className="top-0.5 right-0.5" />
    </article>
  )
}

/** The list card for Explore: a square photo and the essentials beside it. */
export function ResultCard({ card, onOpen }: { card: RestaurantCard; onOpen?: () => void }) {
  const tag = card.cuisines[0]
  const { photo, tradition } = useCuisinePhoto(tag?.slug, card.id)
  const ink = regionInk(tag?.region ?? "europe")
  const isNew = !!tag && !card.stampedSlugs.includes(tag.slug)
  const { saved, flip } = useSaveToggle(card)
  const walk = walkTime(card.distanceKm)
  return (
    <article className="relative flex gap-3.5 py-3.5">
      <Link to={`/r/${card.id}`} onClick={onOpen} className="press flex min-w-0 flex-1 gap-3.5">
        <PhotoFrame photo={photo} tradition={tradition} width={330} className="size-[92px] shrink-0 rounded-xl">
          {(card.visitCount > 0 || !isNew) && (
            <span className="absolute right-1.5 bottom-1.5 grid size-5 place-items-center rounded-full bg-[rgb(246_241_230/0.94)] text-[#152034]" aria-label={card.visitCount ? "Visited" : "Stamped"}>
              <Check className="size-3" strokeWidth={2.6} />
            </span>
          )}
        </PhotoFrame>
        <div className="min-w-0 flex-1 pt-0.5 pr-9">
          <div className="flex items-center gap-1.5 font-mono text-[10.5px] font-medium tracking-[0.1em] uppercase" style={{ color: ink }}>
            <span className="truncate">{card.cuisines.slice(0, 2).map((c) => c.name).join(" · ")}</span>
          </div>
          <h3 className="mt-0.5 line-clamp-2 font-display text-[17.5px] leading-[1.2]">{card.name}</h3>
          <div className="mt-1 truncate text-[12.5px] text-ink-2">{[walk ?? distance(card.distanceKm), card.neighbourhood, price(card.price)].filter(Boolean).join(" · ")}</div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[12px]">
            {card.openState !== "unknown" && (
              <span className={card.openState === "open" ? "font-medium text-sage" : "text-ink-3"}>{card.openState === "open" ? "Open" : "Closed"}{card.openDetail ? ` · ${card.openDetail}` : ""}</span>
            )}
            <Rating card={card} />
            {card.source === "curated" && <span className="inline-flex items-center gap-0.5 text-gold"><Sparkles className="size-3" />Pick</span>}
            {isNew && <span className="text-terracotta-deep">New stamp</span>}
          </div>
        </div>
      </Link>
      <button
        type="button"
        onClick={flip}
        aria-pressed={saved}
        aria-label={saved ? `Remove ${card.name} from saved` : `Save ${card.name} for later`}
        className={cn("press absolute top-2 -right-1.5 grid size-11 place-items-center rounded-full", saved ? "text-gold" : "text-ink-3")}
      >
        {saved ? <BookmarkCheck className="size-[19px] fill-gold/25" /> : <Bookmark className="size-[19px]" />}
      </button>
    </article>
  )
}

/** A compact row with a thumbnail, for short lists (saved places). */
export function ThumbRow({ card }: { card: RestaurantCard }) {
  const tag = card.cuisines[0]
  const { photo, tradition } = useCuisinePhoto(tag?.slug, card.id)
  return (
    <Link to={`/r/${card.id}`} className="press flex items-center gap-3 py-2.5">
      <PhotoFrame photo={photo} tradition={tradition} width={330} className="size-14 shrink-0 rounded-lg" />
      <div className="min-w-0 flex-1">
        <div className="truncate font-display text-[16.5px]">{card.name}</div>
        <div className="truncate text-[12.5px] text-ink-2">{[tag?.name, distance(card.distanceKm), card.neighbourhood].filter(Boolean).join(" · ")}</div>
      </div>
      <BookmarkCheck className="size-[18px] shrink-0 fill-gold/25 text-gold" aria-label="Saved" />
    </Link>
  )
}
