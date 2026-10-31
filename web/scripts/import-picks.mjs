// Imports one city's editor's picks (reference/picks/<city>.json, in the format the research
// prompt returns) into the server's seed files:
//   - each pick is located by its address and matched to its OpenStreetMap entry, which gives the
//     exact position, the OSM id and whatever hours, phone and website OSM lists. Nothing is
//     guessed: a pick OSM doesn't know keeps its address position and no hours, and a pick whose
//     building can't be found (only its street) is left out and reported.
//   - the city's neighbourhoods become area presets (geocoded; else the middle of their picks).
// Usage: node scripts/import-picks.mjs ../reference/picks/vancouver.json
//        node scripts/import-picks.mjs --add ../reference/picks/toronto-middle-east.json
// --add keeps the city's other picks (a pick with the same name is replaced); without it the file
// is the city's whole list. A file without "neighbourhoods" leaves the city's presets alone.
// A pick may name its own "municipality" (Mississauga, Vaughan) when it isn't in the city proper.
// Polite to the free services it uses: one geocode a second, one Overpass query per city,
// identified User-Agent.
import { readFileSync, writeFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const here = dirname(fileURLToPath(import.meta.url))
const SEED = resolve(here, "../../server/src/PalatePassport.Api/Seed")
const UA = "PalatePassport/1.0 (+https://github.com/UmaisNisar/palate-passport)"
const OVERPASS = ["https://maps.mail.ru/osm/tools/overpass/api/interpreter", "https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter"]
const today = new Date().toISOString().slice(0, 10)

const adding = process.argv.includes("--add")
const file = process.argv.slice(2).find((a) => !a.startsWith("--"))
if (!file) throw new Error("usage: node scripts/import-picks.mjs [--add] <city.json>")
const input = JSON.parse(readFileSync(file, "utf8"))
const areasFile = JSON.parse(readFileSync(`${SEED}/areas.json`, "utf8"))
const curated = JSON.parse(readFileSync(`${SEED}/curated-restaurants.json`, "utf8"))
const slugs = new Set(JSON.parse(readFileSync(`${SEED}/traditions.json`, "utf8")).traditions.map((t) => t.slug))

const fold = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
const slug = (s) => fold(s).replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
const metro = areasFile.metros.find((m) => fold(m.name) === fold(input.city) || m.id === slug(input.city))
if (!metro) throw new Error(`No metro for "${input.city}" in areas.json; add it there first`)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const km = (a, b) => {
  const r = (d) => (d * Math.PI) / 180
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(h))
}
const round = (n) => Math.round(n * 1e6) / 1e6

let lastNominatim = 0
async function geocode(q) {
  await sleep(Math.max(0, 1100 - (Date.now() - lastNominatim)))
  lastNominatim = Date.now()
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=ca&q=${encodeURIComponent(q)}`
  const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(30_000) }).catch(() => null)
  if (!res?.ok) return []
  return (await res.json()).map((h) => ({ lat: +h.lat, lng: +h.lon, cls: h.category ?? h.class, type: h.type, bbox: h.boundingbox?.map(Number) }))
}

async function overpass(query) {
  for (const endpoint of OVERPASS) {
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded" },
        body: `data=${encodeURIComponent(query)}`,
        signal: AbortSignal.timeout(150_000),
      })
      if (res.ok) return (await res.json()).elements ?? []
      console.log(`  ${endpoint} answered ${res.status}`)
    } catch (e) {
      console.log(`  ${endpoint} failed: ${e.message}`)
    }
    await sleep(2000)
  }
  return null
}

// Names compared without accents, punctuation or filler words: "Zab Bite - Thai E-Sarn Cuisine" ~ "Zab Bite".
const FILLER = new Set(["the", "and", "restaurant", "resto", "cuisine", "kitchen", "cafe", "bar", "house", "by", "de", "la", "le", "chinese", "thai"])
const words = (s) => fold(s).replace(/&/g, " ").replace(/[^a-z0-9]+/g, " ").split(" ").filter((w) => w && !FILLER.has(w))
function likeness(a, b) {
  const A = words(a)
  const B = words(b)
  if (!A.length || !B.length) return 0
  const joinedA = A.join("")
  const joinedB = B.join("")
  if (joinedA === joinedB) return 1
  if (joinedA.includes(joinedB) || joinedB.includes(joinedA)) return 0.9
  const shared = A.filter((w) => B.includes(w)).length
  return shared / Math.min(A.length, B.length) - 0.1
}

// "#108 – 4440 West Saanich Road", "123-3600 Uptown Blvd", "407 Swift St, #100", "1001 Douglas St,
// Unit G2A" → the street address.
const street = (a) =>
  a
    .replace(/^#\s*\w+\s*[–-]\s*/, "")
    .replace(/^\w+-(?=\d+\s)/, "")
    .replace(/^[\w ]{1,6},\s*(?=\d)/, "")
    .replace(/\bTr\.?$/, "Trail")
    .replace(/\s+U\d+\w*$/, "")
    .replace(/,\s*(\d+(st|nd|rd|th)|ground|main|upper|lower)\s+(floor|level)\b/gi, "")
    .replace(/,?\s*(#|unit|suite|ste\.?)\s*[\w-]+/gi, "")
    .replace(/\./g, "")
    .trim()

// Where each pick is, by address: exact when the geocoder knows the building, rough (the street)
// otherwise. A city's suburbs aren't always "in" it, so retry with just the province, then with
// the restaurant's own name.
async function locate(p) {
  const near = (hits) => hits.find((h) => km(h, metro) < 40)
  // Some cities name their streets "114 Street", others "2nd Avenue": try both spellings.
  const at = street(p.address)
  const plain = at.replace(/\b(\d+)(st|nd|rd|th)\b/gi, "$1")
  const town = p.municipality ?? input.city
  const tries = [`${at}, ${town}, ${input.province}`, ...(plain !== at ? [`${plain}, ${town}, ${input.province}`] : []), `${at}, ${input.province}`, `${p.name}, ${town}, ${input.province}`]
  let rough = null
  for (const q of tries) {
    const h = near(await geocode(q))
    // A street, or a whole city or district (what an unparsed address falls back to), isn't a building.
    const vague = h && (h.cls === "highway" || h.cls === "boundary" || ["city", "town", "village", "suburb", "neighbourhood", "quarter"].includes(h.type))
    if (h && !vague) return { ...h, exact: true }
    rough ??= h
  }
  return rough && { ...rough, exact: false }
}

const located = []
for (const p of input.picks) {
  console.log(`… locating ${p.name}`)
  located.push(slugs.has(p.tradition) ? await locate(p) : null)
}

// One query for every named eating place around all the picks, matched locally.
const pts = located.filter(Boolean)
const pad = 0.02
const bbox = pts.length
  ? [Math.min(...pts.map((x) => x.lat)) - pad, Math.min(...pts.map((x) => x.lng)) - pad, Math.max(...pts.map((x) => x.lat)) + pad, Math.max(...pts.map((x) => x.lng)) + pad]
  : null
console.log("… fetching OpenStreetMap eating places")
const places = bbox
  ? await overpass(`[out:json][timeout:120];nwr["name"]["amenity"~"^(restaurant|fast_food|cafe|food_court|bar|pub|ice_cream)$"](${bbox.map((v) => v.toFixed(5)).join(",")});out center tags;`)
  : []
if (places === null) throw new Error("Overpass unavailable on every mirror; nothing written. Try again later.")
const where = (e) => ({ lat: e.lat ?? e.center.lat, lng: e.lon ?? e.center.lon })

function findInOsm(pick, at) {
  // Near an exact address the name can be looser; along a street it has to be nearly exact.
  const radius = at.exact ? 0.3 : 1.5
  const need = at.exact ? 0.6 : 0.85
  return places
    .map((e) => ({ e, score: likeness(pick.name, e.tags.name), d: km(at, where(e)) }))
    .filter((x) => x.d <= radius && x.score >= need)
    .sort((a, b) => b.score - a.score || a.d - b.d)[0]?.e
}

const report = []
const imported = []
const names = new Set(input.picks.map((p) => fold(p.name)))
const kept = curated.filter((r) => !(r.key.startsWith(`${metro.id}/`) && (!adding || names.has(fold(r.name)))))
const seenKeys = new Set(kept.map((r) => r.key))
input.picks.forEach((p, i) => {
  const line = { name: p.name, tradition: p.tradition }
  if (!slugs.has(p.tradition)) return report.push({ ...line, result: `SKIPPED: unknown cuisine "${p.tradition}"` })
  const at = located[i]
  if (!at) return report.push({ ...line, result: "SKIPPED: address not found" })
  const e = findInOsm(p, at)
  // A street-level position could be a kilometre off: only use it when OSM corrects it.
  if (!e && !at.exact) return report.push({ ...line, result: "SKIPPED: only the street was found, and no OSM match on it" })
  const pos = e ? where(e) : at
  let key = `${metro.id}/${p.tradition}`
  for (let n = 2; seenKeys.has(key); n++) key = `${metro.id}/${p.tradition}-${n}`
  seenKeys.add(key)
  const t = e?.tags ?? {}
  imported.push({
    key,
    tradition: p.tradition,
    name: p.name,
    address: p.address,
    neighbourhood: p.neighbourhood ?? null,
    city: p.municipality ?? input.city,
    lat: round(pos.lat),
    lng: round(pos.lng),
    coordSource: e ? "osm" : "address",
    osmId: e ? `${e.type}/${e.id}` : null,
    openingHours: t.opening_hours ?? null,
    website: t.website ?? t["contact:website"] ?? null,
    phone: t.phone ?? t["contact:phone"] ?? null,
    order: p.order,
    note: p.note ?? null,
    porkCaution: !!p.porkCaution,
    listedHalal: !!p.listedHalal,
    worthTheTrip: !!p.worthTheTrip,
    price: Math.min(4, Math.max(1, p.price ?? 2)),
    checkedOn: today,
    source: p.source ?? null,
  })
  report.push({ ...line, result: e ? `OSM ${e.type}/${e.id} "${t.name}"${t.opening_hours ? " + hours" : ""}` : "address only (not in OSM: no hours)" })
})

// Neighbourhood presets: geocoded where OSM knows the name as a place, else the middle of its picks.
const PLACE_TYPES = new Set(["neighbourhood", "suburb", "quarter", "city_block", "administrative", "residential", "census", "locality", "hamlet", "village", "town"])
const areas = []
for (const name of input.neighbourhoods ?? []) {
  console.log(`… ${name} (neighbourhood)`)
  // Suburbs that are their own municipality (Esquimalt, Laval) aren't "in" the city: retry by province.
  const isPlace = (h) => km(h, metro) < 30 && (PLACE_TYPES.has(h.type) || h.cls === "place" || h.cls === "boundary")
  let place = (await geocode(`${name}, ${input.city}, ${input.province}`)).find(isPlace)
  place ??= (await geocode(`${name}, ${input.province}`)).find(isPlace)
  const mine = imported.filter((r) => r.neighbourhood === name)
  let centre = null
  let radiusKm = 0.8
  let how = ""
  if (place) {
    centre = place
    if (place.bbox) {
      const [s, n, w, e] = place.bbox
      radiusKm = Math.min(2.5, Math.max(0.5, km({ lat: s, lng: w }, { lat: n, lng: e }) / 2))
    }
    how = `geocoded (${place.type})`
  } else if (mine.length) {
    centre = { lat: mine.reduce((a, r) => a + r.lat, 0) / mine.length, lng: mine.reduce((a, r) => a + r.lng, 0) / mine.length }
    how = `middle of ${mine.length} pick${mine.length > 1 ? "s" : ""}`
  }
  // A preset placed earlier (by hand, say) stays where it was.
  const earlier = areasFile.areas.find((a) => a.id === `${metro.id}-${slug(name)}`)
  if (!centre && earlier) {
    areas.push(earlier)
    report.push({ name, tradition: "(neighbourhood)", result: "kept its earlier position" })
    continue
  }
  if (!centre) {
    report.push({ name, tradition: "(neighbourhood)", result: "SKIPPED: not found and no picks there" })
    continue
  }
  areas.push({ id: `${metro.id}-${slug(name)}`, name, city: input.city, metro: metro.id, lat: round(centre.lat), lng: round(centre.lng), radiusKm: Math.round(radiusKm * 10) / 10 })
  report.push({ name, tradition: "(neighbourhood)", result: how })
}

// The city's first preset is its centre (it labels a first visit: "Downtown Vancouver"). Keep the
// existing centre unless the list brings its own "Downtown".
const before = areasFile.areas.filter((a) => a.metro === metro.id)
const centre = areas.find((a) => /^downtown$/i.test(a.name)) ?? before[0]
const cityAreas = [centre, ...areas.filter((a) => a !== centre && a.name !== centre?.name)].filter(Boolean)
if (input.neighbourhoods) {
  areasFile.areas = [...areasFile.areas.filter((a) => a.metro !== metro.id), ...cityAreas]
  writeFileSync(`${SEED}/areas.json`, JSON.stringify(areasFile, null, 2) + "\n")
}
writeFileSync(`${SEED}/curated-restaurants.json`, JSON.stringify([...kept, ...imported], null, 2) + "\n")

console.table(report)
console.log(`${input.city}: ${imported.length} of ${input.picks.length} picks (${imported.filter((r) => r.osmId).length} matched in OSM, ${imported.filter((r) => r.openingHours).length} with hours), ${input.neighbourhoods ? `${cityAreas.length} neighbourhood presets` : "presets unchanged"}.`)
