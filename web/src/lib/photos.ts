import data from "@/data/cuisine-photos.json"

/**
 * Photographs of each cuisine, from Wikimedia Commons (see scripts/cuisine-photos.mjs).
 * OpenStreetMap carries no restaurant photos, so these always illustrate the cuisine — never a
 * particular kitchen — and are captioned and credited wherever they appear.
 */
export interface CuisinePhoto {
  src: string
  width: number
  height: number
  subject: string
  kind: "cuisine" | "dish"
  file: string
  author: string
  license: string
  licenseUrl: string | null
  page: string
}

const PHOTOS = data as Record<string, CuisinePhoto[]>

/** A tradition's photos, borrowing its parent cuisine's when it has none of its own. */
export function photosFor(slug: string | undefined, parent?: string | null): CuisinePhoto[] {
  if (!slug) return []
  const own = PHOTOS[slug] ?? []
  return own.length || !parent ? own : (PHOTOS[parent] ?? [])
}

function hash(s: string) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

/** One photo, chosen stably by a seed (e.g. a restaurant id) so neighbouring cards vary. */
export function pickPhoto(slug: string | undefined, seed = "", parent?: string | null): CuisinePhoto | null {
  const list = photosFor(slug, parent)
  if (list.length === 0) return null
  return seed ? list[hash(seed) % list.length] : list[0]
}

/** Commons serves fixed thumbnail widths; smaller ones keep rails and thumbnails light on mobile data. */
export function sized(src: string, width: 330 | 500 | 960) {
  return src.replace(/\/960px-/, `/${width}px-`)
}

/** The photo whose subject is a given dish, if we have one. */
export function dishPhoto(slug: string, dish: string): CuisinePhoto | null {
  return (PHOTOS[slug] ?? []).find((p) => p.kind === "dish" && p.subject.toLowerCase() === dish.toLowerCase()) ?? null
}
