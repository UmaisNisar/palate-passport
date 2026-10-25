// Screenshot tour. Uses Playwright's default bundled headless Chromium only (no channel, not headed).
import { chromium } from "@playwright/test"
const OUT = process.argv[2]
const BASE = process.argv[3] ?? "http://localhost:5173"
const browser = await chromium.launch()
const errors = []
async function tour(name, viewport, mobile) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile, colorScheme: name.includes("dark") ? "dark" : "light" })
  const page = await ctx.newPage()
  page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`))
  page.on("console", (m) => { if (m.type() === "error") errors.push(`${name} console: ${m.text()}`) })
  await page.goto(BASE + "/welcome")
  await page.waitForTimeout(1200)
  await page.screenshot({ path: `${OUT}/${name}-welcome.png` })
  await page.getByText("Look around as a guest").click()
  await page.waitForURL(BASE + "/")
  await page.waitForTimeout(3500)
  await page.screenshot({ path: `${OUT}/${name}-discover.png`, fullPage: true })
  await page.goto(BASE + "/passport"); await page.waitForTimeout(1500)
  await page.screenshot({ path: `${OUT}/${name}-passport.png`, fullPage: !mobile })
  await page.goto(BASE + "/explore"); await page.waitForTimeout(3500)
  await page.screenshot({ path: `${OUT}/${name}-explore.png` })
  await ctx.close()
}
await tour("desk", { width: 1440, height: 900 }, false)
await tour("mob", { width: 390, height: 844 }, true)
await browser.close()
console.log(errors.slice(0, 30).join("\n") || "no errors")
