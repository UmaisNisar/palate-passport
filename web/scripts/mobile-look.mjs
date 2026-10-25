// Screenshots of the mobile experience as a guest (bundled headless Chromium).
//   node scripts/mobile-look.mjs <outDir> <baseUrl> <scheme> <width>x<height> <name>=<path>[!fullpage] ...
import { chromium, devices } from "@playwright/test"
const [OUT, BASE, scheme = "light", size = "390x844", ...shots] = process.argv.slice(2)
const [width, height] = size.split("x").map(Number)
const b = await chromium.launch()
const ctx = await b.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: scheme, userAgent: devices["iPhone 13"].userAgent })
const p = await ctx.newPage()
p.on("pageerror", (e) => console.log("pageerror", e.message))
p.on("console", (m) => m.type() === "error" && !/401|Failed to load resource/.test(m.text()) && console.log("console", m.text().slice(0, 200)))
await p.goto(BASE + "/welcome"); await p.getByText("Look around as a guest").click(); await p.waitForURL(BASE + "/"); await p.waitForTimeout(1500)
for (const s of shots) {
  const name = s.slice(0, s.indexOf("="))
  const rest = s.slice(s.indexOf("=") + 1)
  const [path, mode] = rest.split("!")
  await p.goto(BASE + path); await p.waitForTimeout(3500)
  await p.screenshot({ path: `${OUT}/${name}.png`, fullPage: mode === "full" })
  const overflow = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  if (overflow > 0) console.log(name, "HORIZONTAL OVERFLOW", overflow)
}
await p.evaluate(() => fetch("/api/me", { method: "DELETE", headers: { "Content-Type": "application/json", "X-Requested-With": "palate" }, body: JSON.stringify({ confirm: "DELETE" }) }))
await b.close()
