// Visual check of note styles in both themes (bundled headless Chromium).
import { chromium } from "@playwright/test"
const [OUT, BASE] = process.argv.slice(2)
const b = await chromium.launch()
for (const scheme of ["dark", "light"]) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 860 }, colorScheme: scheme })
  const p = await ctx.newPage()
  await p.goto(BASE + "/welcome"); await p.getByText("Look around as a guest").click(); await p.waitForURL(BASE + "/"); await p.waitForTimeout(1500)
  await p.goto(BASE + "/cuisine/japanese"); await p.waitForTimeout(2500)
  await p.getByText("If you avoid pork").scrollIntoViewIfNeeded()
  await p.screenshot({ path: `${OUT}/note-${scheme}-cuisine.png` })
  await p.goto(BASE + "/explore?cuisine=filipino&picks=1"); await p.waitForTimeout(2500)
  await p.locator('ul[aria-label="Restaurants"] h3 a').first().click(); await p.waitForTimeout(2500)
  await p.screenshot({ path: `${OUT}/note-${scheme}-restaurant.png` })
  await p.evaluate(() => fetch("/api/me", { method: "DELETE", headers: { "Content-Type": "application/json", "X-Requested-With": "palate" }, body: JSON.stringify({ confirm: "DELETE" }) }))
  await ctx.close()
}
await b.close()
