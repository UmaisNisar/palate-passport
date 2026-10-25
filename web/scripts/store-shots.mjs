// Screenshots for the web app manifest (Chrome's install sheet), taken from the real UI with a
// temporary account holding a few genuine stamps; the account is deleted afterwards.
//   node scripts/store-shots.mjs [baseUrl]
import { chromium, devices } from "@playwright/test"
const BASE = process.argv[2] ?? "http://localhost:5173"
const b = await chromium.launch()
const phone = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: "light", userAgent: devices["iPhone 13"].userAgent })
const p = await phone.newPage()
const email = `shots-${Date.now()}@example.com`
await p.goto(BASE + "/signup")
await p.getByLabel("What should we call you?").fill("Ama")
await p.getByLabel("Email").fill(email)
await p.getByLabel("Password").fill("correct horse battery")
await p.getByRole("button", { name: "Create passport" }).click()
await p.waitForURL(BASE + "/")
await p.evaluate(async () => {
  const h = { "Content-Type": "application/json", "X-Requested-With": "palate" }
  const res = await (await fetch("/api/discover?lat=43.6529&lng=-79.398&radiusKm=6&curatedOnly=true&pageSize=40")).json()
  const seen = new Set()
  const picks = res.items.filter((c) => c.cuisines[0] && !seen.has(c.cuisines[0].slug) && seen.add(c.cuisines[0].slug)).slice(0, 6)
  let day = 3
  for (const c of picks) {
    const d = new Date(Date.now() - day++ * 6 * 86400000).toISOString().slice(0, 10)
    await fetch("/api/visits", { method: "POST", headers: h, body: JSON.stringify({ id: crypto.randomUUID(), restaurantId: c.id, placeName: null, traditionSlug: c.cuisines[0].slug, visitedOn: d, dishes: [], review: null }) })
  }
})
for (const [name, path] of [["phone-discover", "/"], ["phone-passport", "/passport"], ["phone-explore", "/explore"]]) {
  await p.goto(BASE + path)
  await p.waitForTimeout(3500)
  await p.screenshot({ path: `public/screenshots/${name}.jpg`, type: "jpeg", quality: 82 })
}
const laptop = await b.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: "light", storageState: await phone.storageState() })
const l = await laptop.newPage()
await l.goto(BASE + "/")
await l.waitForTimeout(3500)
await l.screenshot({ path: "public/screenshots/desktop-discover.jpg", type: "jpeg", quality: 82 })
await p.evaluate(() => fetch("/api/me", { method: "DELETE", headers: { "Content-Type": "application/json", "X-Requested-With": "palate" }, body: JSON.stringify({ confirm: "DELETE", password: "correct horse battery" }) }))
await b.close()
