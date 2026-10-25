// Walks the core loop as a guest: restaurant → stamp → review → journal → passport.
// Default bundled headless Chromium only.
import { chromium } from "@playwright/test"
const OUT = process.argv[2]
const BASE = process.argv[3] ?? "http://localhost:5173"
const mobile = process.argv[4] === "mobile"
const browser = await chromium.launch()
const ctx = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 900 } })
const page = await ctx.newPage()
const errors = []
page.on("pageerror", (e) => errors.push(e.message))
page.on("console", (m) => m.type() === "error" && !m.text().includes("401") && errors.push(m.text()))
const p = mobile ? "mob" : "desk"
await page.goto(BASE + "/welcome")
await page.getByText("Look around as a guest").click()
await page.waitForURL(BASE + "/")
await page.waitForTimeout(2500)
await page.getByRole("link", { name: "See the place" }).click()
await page.waitForTimeout(2500)
await page.screenshot({ path: `${OUT}/${p}-restaurant.png`, fullPage: true })
await page.getByRole("button", { name: /I ate here/ }).last().click()
await page.waitForTimeout(900)
await page.screenshot({ path: `${OUT}/${p}-stamp-confirm.png` })
await page.getByRole("button", { name: "Press the stamp" }).click()
await page.waitForTimeout(420)
await page.screenshot({ path: `${OUT}/${p}-stamp-landing.png` })
await page.waitForTimeout(1200)
await page.screenshot({ path: `${OUT}/${p}-stamp-done.png` })
await page.getByRole("radio", { name: "4 stars" }).first().click()
await page.waitForTimeout(900)
await page.getByLabel("Tasting notes").fill("Rich, peanutty oxtail stew with a sharp bagoong on the side. Halo-halo was a riot of textures.")
await page.screenshot({ path: `${OUT}/${p}-review.png` })
await page.getByRole("button", { name: "Save to journal" }).click()
await page.waitForTimeout(2200)
await page.goto(BASE + "/journal"); await page.waitForTimeout(1800)
await page.screenshot({ path: `${OUT}/${p}-journal.png` })
await page.goto(BASE + "/passport"); await page.waitForTimeout(1800)
await page.screenshot({ path: `${OUT}/${p}-passport-after.png` })
await page.goto(BASE + "/explore"); await page.waitForTimeout(4000)
await page.screenshot({ path: `${OUT}/${p}-explore.png` })
await browser.close()
console.log(errors.join("\n") || "no errors")
