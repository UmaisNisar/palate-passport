import { devices, expect, test, type Page } from "@playwright/test"

const PASSWORD = "correct horse battery"
const iPhone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: devices["iPhone 13"].userAgent }

async function register(page: Page, email: string) {
  await page.goto("/signup")
  await page.getByLabel("What should we call you?").fill("Ama")
  await page.getByLabel("Email").fill(email)
  await page.getByLabel("Password").fill(PASSWORD)
  await page.getByRole("button", { name: "Create passport" }).click()
  await page.waitForURL("**/")
}

async function cleanup(page: Page) {
  const status = await page.evaluate(async (pw) => {
    const r = await fetch("/api/me", { method: "DELETE", headers: { "Content-Type": "application/json", "X-Requested-With": "palate" }, body: JSON.stringify({ confirm: "DELETE", password: pw }) })
    return r.status
  }, PASSWORD)
  expect(status).toBe(204)
}

test("the app asks to be added to the Home Screen on a return visit, with the steps for this phone", async ({ browser }) => {
  const ctx = await browser.newContext(iPhone)
  const first = await ctx.newPage()
  await register(first, `install-${Date.now()}@example.com`)
  // Never on the very first visit.
  await first.waitForTimeout(4500)
  await expect(first.getByRole("dialog", { name: "Install Palate Passport" })).toHaveCount(0)

  // A new tab is a new visit.
  const second = await ctx.newPage()
  await second.goto("/")
  const card = second.getByRole("dialog", { name: "Install Palate Passport" })
  await expect(card).toBeVisible({ timeout: 10_000 })
  await expect(card).toContainText("Add to Home Screen")
  await card.getByRole("button", { name: "Got it" }).click()
  await expect(card).toHaveCount(0)

  // "Not now" holds for a while.
  const third = await ctx.newPage()
  await third.goto("/")
  await third.waitForTimeout(4500)
  await expect(third.getByRole("dialog", { name: "Install Palate Passport" })).toHaveCount(0)

  // Profile always offers it, with the steps.
  await third.goto("/settings")
  await third.getByRole("button", { name: /Add to Home Screen/ }).click()
  await expect(third.getByText(/Add to Home Screen/).last()).toBeVisible()

  await cleanup(third)
  await ctx.close()
})

// The service worker only runs in a production build, so this needs a deployed (or previewed) app.
test("a production build is installable, and opens offline once it has been visited", async ({ browser }) => {
  test.skip(!process.env.E2E_BASE_URL, "needs a production build: set E2E_BASE_URL")
  const ctx = await browser.newContext(iPhone)
  const page = await ctx.newPage()
  await register(page, `offline-${Date.now()}@example.com`)

  const manifest = await page.evaluate(async () => (await fetch("/manifest.webmanifest")).json())
  expect(manifest.display).toBe("standalone")
  expect(manifest.icons.some((i: { purpose?: string }) => i.purpose === "maskable")).toBe(true)

  // Chrome's own installability check.
  const cdp = await ctx.newCDPSession(page)
  const { installabilityErrors } = (await cdp.send("Page.getInstallabilityErrors")) as { installabilityErrors: unknown[] }
  expect(installabilityErrors).toEqual([])

  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
  await page.goto("/passport")
  await page.waitForTimeout(1500)

  await ctx.setOffline(true)
  await page.goto("/")
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible()
  await expect(page.getByText(/offline/i).first()).toBeVisible()
  await ctx.setOffline(false)

  await cleanup(page)
  await ctx.close()
})
