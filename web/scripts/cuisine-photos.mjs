// Resolves real, freely licensed photographs for every cuisine tradition from Wikimedia Commons:
// the lead image of the cuisine's Wikipedia article plus the lead images of its classic dishes.
// Writes src/data/cuisine-photos.json with author and licence for attribution.
//
//   node scripts/cuisine-photos.mjs            # resolve everything
//   node scripts/cuisine-photos.mjs --sheet    # also write a contact sheet to review by eye
//
// Restaurants in OpenStreetMap carry no photos, so these illustrate the *cuisine* and are always
// captioned that way in the UI. Entries in cuisine-photos.reject.json were reviewed by eye and judged
// unsuitable (maps, buildings, a polo match, the wrong dish); "slug:fragment" rejects for one cuisine only.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const here = dirname(fileURLToPath(import.meta.url))
const seed = JSON.parse(readFileSync(resolve(here, "../../server/src/PalatePassport.Api/Seed/traditions.json"), "utf8"))
const out = resolve(here, "../src/data/cuisine-photos.json")
const UA = "PalatePassportBuild/1.0 (https://palate-passport-app.vercel.app)"

/** Article titles where "<Name> cuisine" isn't the right page. */
const ARTICLE = {
  shanghainese: "Shanghai cuisine",
  "northern-chinese": "Northern Chinese cuisine",
  lanzhou: "Lanzhou beef noodles",
  isan: "Isan cuisine",
  "indo-chinese": "Indian Chinese cuisine",
  "west-african": "West African cuisine",
  "southern-us": "Cuisine of the Southern United States",
  "cajun-creole": "Cajun cuisine",
  quebecois: "Quebec cuisine",
  "hong-kong": "Hong Kong cuisine",
  "south-indian": "South Indian cuisine",
  gulf: "Eastern Arabian cuisine",
}

const REJECT = JSON.parse(readFileSync(resolve(here, "cuisine-photos.reject.json"), "utf8"))
const rejected = (file, slug) =>
  REJECT.some((r) => {
    const [scope, fragment] = r.includes(":") ? r.split(":") : [null, r]
    return (!scope || scope === slug) && file.includes(fragment)
  })

async function getJson(url) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url, { headers: { "User-Agent": UA, "Api-User-Agent": UA } })
    if (res.ok) return res.json()
    await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)))
  }
  throw new Error(`Failed: ${url}`)
}

const chunk = (xs, n) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n))

/** title -> lead image file name (free licences only) */
async function leadImages(titles) {
  const map = new Map()
  for (const part of chunk([...new Set(titles)], 45)) {
    const u = new URL("https://en.wikipedia.org/w/api.php")
    Object.entries({ action: "query", format: "json", formatversion: "2", prop: "pageimages", piprop: "name", pilicense: "free", redirects: "1", titles: part.join("|") }).forEach(([k, v]) => u.searchParams.set(k, v))
    const j = await getJson(u)
    const norm = new Map()
    for (const n of j.query?.normalized ?? []) norm.set(n.to, n.from)
    for (const r of j.query?.redirects ?? []) norm.set(r.to, norm.get(r.from) ?? r.from)
    for (const p of j.query?.pages ?? []) {
      if (!p.pageimage) continue
      const original = norm.get(p.title) ?? p.title
      map.set(original, p.pageimage)
      map.set(p.title, p.pageimage)
    }
  }
  return map
}

const strip = (html) => (html ?? "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim()
/** Commons' fallback credit ("No machine-readable author provided. X assumed …") becomes just X. */
const author = (html) => {
  const a = strip(html)
  return a.match(/No machine-readable author provided\.\s*(.+?) assumed/)?.[1] ?? a
}

/** file name -> { src, width, height, author, license, licenseUrl, page } from Commons */
async function fileInfo(files) {
  const map = new Map()
  for (const part of chunk([...new Set(files)], 45)) {
    const u = new URL("https://commons.wikimedia.org/w/api.php")
    Object.entries({ action: "query", format: "json", formatversion: "2", prop: "imageinfo", iiprop: "url|extmetadata|size|mime", iiurlwidth: "960", titles: part.map((f) => `File:${f}`).join("|") }).forEach(([k, v]) => u.searchParams.set(k, v))
    const j = await getJson(u)
    for (const p of j.query?.pages ?? []) {
      const ii = p.imageinfo?.[0]
      if (!ii || !/image\/(jpeg|png|webp)/.test(ii.mime)) continue
      const m = ii.extmetadata ?? {}
      const license = strip(m.LicenseShortName?.value)
      if (!license || /fair use|non-free/i.test(license)) continue
      const name = p.title.replace(/^File:/, "").replace(/ /g, "_")
      map.set(name, {
        src: (ii.thumburl ?? ii.url).split("?")[0],
        width: ii.thumbwidth ?? ii.width,
        height: ii.thumbheight ?? ii.height,
        author: author(m.Artist?.value).slice(0, 120) || "Unknown author",
        license,
        licenseUrl: m.LicenseUrl?.value ?? null,
        page: ii.descriptionurl,
      })
    }
  }
  return map
}

const looksWrong = (file) => /map|flag|logo|locator|svg$|coat_of_arms|emblem|chart|diagram/i.test(file)

const traditions = seed.traditions
const cuisineTitle = (t) => ARTICLE[t.slug] ?? `${t.name} cuisine`
const wanted = []
for (const t of traditions) {
  wanted.push(cuisineTitle(t))
  for (const d of t.dishes.slice(0, 4)) wanted.push(d.name)
}
console.log(`Looking up ${wanted.length} articles…`)
const leads = await leadImages(wanted)
const files = [...leads.values()].map((f) => f.replace(/ /g, "_")).filter((f) => !looksWrong(f))
console.log(`Resolving ${files.length} files on Commons…`)
const info = await fileInfo(files)

const result = {}
let missing = 0
for (const t of traditions) {
  const picks = []
  const seen = new Set()
  const add = (title, subject, kind) => {
    const f = leads.get(title)?.replace(/ /g, "_")
    if (!f || seen.has(f) || rejected(f, t.slug) || looksWrong(f)) return
    const i = info.get(f)
    if (!i || i.width < 400) return
    seen.add(f)
    picks.push({ ...i, file: f, subject, kind })
  }
  add(cuisineTitle(t), `${t.name} cooking`, "cuisine")
  for (const d of t.dishes.slice(0, 4)) if (picks.length < 3) add(d.name, d.name, "dish")
  if (picks.length === 0) missing++
  result[t.slug] = picks
}

// Every URL must actually load; drop any thumbnail Commons won't serve.
for (const [slug, ps] of Object.entries(result)) {
  const ok = []
  for (const p of ps) {
    const res = await fetch(p.src, { method: "HEAD", headers: { "User-Agent": UA } })
    if (res.ok) ok.push(p)
    else console.log(`  ${slug}: ${res.status} for ${p.file}`)
  }
  result[slug] = ok
}

mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, JSON.stringify(result, null, 0) + "\n")
console.log(`Wrote ${out}: ${traditions.length - missing} traditions with photos, ${missing} without.`)

if (process.argv.includes("--sheet")) {
  const cells = Object.entries(result)
    .flatMap(([slug, ps]) =>
      ps.length
        ? ps.map((p) => `<figure><img src="${p.src.replace("/960px-", "/330px-")}"><figcaption><b>${slug}</b> · ${p.subject}<br><small>${p.file}</small></figcaption></figure>`)
        : [`<figure class="none"><figcaption><b>${slug}</b> · none</figcaption></figure>`],
    )
    .join("")
  const sheet = resolve(process.env.SHEET_DIR ?? here, "contact-sheet.html")
  writeFileSync(sheet, `<!doctype html><meta charset=utf-8><style>body{font:11px sans-serif;margin:8px;display:grid;grid-template-columns:repeat(6,1fr);gap:6px}img{width:100%;height:120px;object-fit:cover}figure{margin:0}small{color:#777;word-break:break-all}.none{background:#fdd;height:120px}</style>${cells}`)
  console.log(`Contact sheet: ${sheet}`)
}
