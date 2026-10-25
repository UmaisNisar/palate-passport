import { devices, expect, test, type Browser, type Page } from "@playwright/test"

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

async function signIn(page: Page, email: string) {
  await page.goto("/signin")
  await page.getByLabel("Email").fill(email)
  await page.getByLabel("Password").fill(PASSWORD)
  await page.getByRole("button", { name: "Sign in" }).click()
  await page.waitForURL("**/")
}

/** Opens the first editor's pick for a cuisine and stamps it. */
async function stampCuisine(page: Page, cuisine: string, review?: { stars: number; notes: string }) {
  await page.goto(`/explore?cuisine=${cuisine}&picks=1`)
  await page.locator('ul[aria-label="Restaurants"] h3 a').first().click()
  await page.getByRole("button", { name: /I ate here|Log another visit/ }).last().click()
  await page.getByRole("button", { name: /Press the stamp|Add this visit/ }).click()
  await expect(page.getByRole("heading", { name: /Stamped\.|Added to your journal/ })).toBeVisible()
  if (review) {
    await page.getByRole("radio", { name: `${review.stars} stars` }).first().click()
    await page.getByLabel("Tasting notes").fill(review.notes)
    await page.getByRole("button", { name: "Save to journal" }).click()
    await expect(page.getByText("Written into your journal")).toBeVisible()
  }
}

/** Deletes the signed-in passport so runs against production leave nothing behind. */
async function cleanup(page: Page, password: string | null = PASSWORD) {
  const status = await page.evaluate(async (pw) => {
    const r = await fetch("/api/me", { method: "DELETE", headers: { "Content-Type": "application/json", "X-Requested-With": "palate" }, body: JSON.stringify({ confirm: "DELETE", password: pw }) })
    return r.status
  }, password)
  expect(status).toBe(204)
}

async function device(browser: Browser, mobile = false) {
  const ctx = await browser.newContext(mobile ? iPhone : { viewport: { width: 1440, height: 900 } })
  return { ctx, page: await ctx.newPage() }
}

test("a passport stamped on the laptop is on the phone, and edits on the phone reach the laptop", async ({ browser }) => {
  const email = `e2e-${Date.now()}@example.com`
  const laptop = await device(browser)
  await register(laptop.page, email)
  await stampCuisine(laptop.page, "japanese", { stars: 4, notes: "Silky chicken broth, perfect egg." })

  // Refresh and a browser restart don't lose anything.
  await laptop.page.reload()
  await laptop.page.goto("/passport")
  await expect(laptop.page.getByRole("link", { name: /Japanese, stamped/ })).toBeVisible()

  const phone = await device(browser, true)
  await signIn(phone.page, email)
  await phone.page.goto("/passport")
  await expect(phone.page.getByRole("link", { name: /Japanese, stamped/ })).toBeVisible()
  await phone.page.goto("/journal")
  await expect(phone.page.getByText("Silky chicken broth, perfect egg.")).toBeVisible()

  // Edit the review on the phone.
  await phone.page.getByText("Silky chicken broth, perfect egg.").click()
  await phone.page.getByRole("button", { name: "Edit review" }).click()
  await phone.page.getByLabel("Tasting notes").fill("Even better the second time I thought about it.")
  await phone.page.getByRole("button", { name: "Save review" }).click()
  await expect(phone.page.getByText("Review saved")).toBeVisible()

  await laptop.page.goto("/journal")
  await expect(laptop.page.getByText("Even better the second time I thought about it.")).toBeVisible()

  await cleanup(laptop.page)
  await laptop.ctx.close()
  await phone.ctx.close()
})

test("undo takes an accidental stamp back off the passport", async ({ browser }) => {
  const { ctx, page } = await device(browser)
  await register(page, `undo-${Date.now()}@example.com`)
  await stampCuisine(page, "peruvian")
  await page.getByRole("button", { name: "Undo", exact: true }).click() // the toast action, reachable while the sheet is open
  await expect(page.getByText("Stamp undone")).toBeVisible()
  await page.goto("/passport")
  await expect(page.getByRole("link", { name: "Peruvian, not yet stamped" })).toBeVisible()
  await cleanup(page)
  await ctx.close()
})

test("when location is refused, a neighbourhood can be chosen by hand", async ({ browser }) => {
  const ctx = await browser.newContext({ permissions: [] })
  const page = await ctx.newPage()
  await page.goto("/welcome")
  await page.getByText("Look around as a guest").click()
  await page.waitForURL("**/")
  await page.getByRole("button", { name: "Use my location" }).click()
  await expect(page.getByText(/Location is blocked/)).toBeVisible()
  await page.getByRole("button", { name: "Choose area" }).click()
  await page.getByRole("button", { name: "Kensington Market" }).click()
  await expect(page.getByRole("button", { name: /Discovering around Kensington Market/ }).first()).toBeVisible()
  await cleanup(page, null)
  await ctx.close()
})

test("a guest's stamps come along when they create an account", async ({ browser }) => {
  const { ctx, page } = await device(browser, true)
  await page.goto("/welcome")
  await page.getByText("Look around as a guest").click()
  await page.waitForURL("**/")
  await stampCuisine(page, "ethiopian")
  await page.getByRole("button", { name: "Done" }).click()
  await page.getByRole("link", { name: "Create an account" }).first().click()
  await page.getByLabel("Email").fill(`guest-${Date.now()}@example.com`)
  await page.getByLabel("Password").fill(PASSWORD)
  await page.getByRole("button", { name: "Create passport" }).click()
  await page.waitForURL("**/")
  await page.goto("/passport")
  await expect(page.getByRole("link", { name: /Ethiopian, stamped/ })).toBeVisible()
  await expect(page.getByText("Guest passport.")).toHaveCount(0)
  await cleanup(page)
  await ctx.close()
})
