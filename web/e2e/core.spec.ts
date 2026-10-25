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

/** Presses and holds, the way a phone stamps. */
async function hold(page: Page, name: RegExp) {
  const box = (await page.getByRole("button", { name }).boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.waitForTimeout(900)
  await page.mouse.up()
}

/** Opens the first editor's pick for a cuisine and stamps it (held on a phone, pressed on a laptop). */
async function stampCuisine(page: Page, cuisine: string, review?: { stars: number; notes: string }) {
  const phone = (page.viewportSize()?.width ?? 1440) < 1024
  await page.goto(`/explore?cuisine=${cuisine}&picks=1`)
  await page.locator('ul[aria-label="Restaurants"] a[href^="/r/"]').first().click()
  await page.getByRole("button", { name: /I ate here|Log another visit/ }).last().click()
  if (phone) await hold(page, /Press and hold to stamp|Hold to add this visit/)
  else await page.getByRole("button", { name: /Press the stamp|Add this visit/ }).click()
  await expect(page.getByRole("heading", { name: /Stamped\.|Added to your journal|Visit logged\./ })).toBeVisible()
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

  // Edit the review on the phone: step through to the notes, change them, save.
  await phone.page.getByText("Silky chicken broth, perfect egg.").click()
  await phone.page.getByRole("button", { name: "Edit review" }).click()
  for (let i = 0; i < 3; i++) await phone.page.getByRole("button", { name: /^(Next|Skip)$/ }).click()
  await phone.page.getByLabel("Tasting notes").fill("Even better the second time I thought about it.")
  await phone.page.getByRole("button", { name: "Save", exact: true }).click()
  await expect(phone.page.getByText("Written into your journal")).toBeVisible()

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

  // Other cities: pick the city, then a neighbourhood in it.
  await page.getByRole("button", { name: /Discovering around/ }).first().click()
  await page.getByRole("group", { name: "Cities" }).getByRole("button", { name: "Vancouver" }).click()
  await expect(page.getByText("Vancouver neighbourhoods")).toBeVisible()
  await page.getByRole("button", { name: "Downtown", exact: true }).click()
  await expect(page.getByRole("button", { name: /Discovering around Downtown Vancouver/ }).first()).toBeVisible()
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
  await page.goto("/settings")
  await page.getByRole("link", { name: "Create an account" }).first().click()
  await page.getByLabel("Email").fill(`guest-${Date.now()}@example.com`)
  await page.getByLabel("Password").fill(PASSWORD)
  await page.getByRole("button", { name: "Create passport" }).click()
  await page.waitForURL("**/")
  await page.goto("/passport")
  await page.getByRole("tab", { name: /Africa/ }).click()
  await expect(page.getByRole("link", { name: /Ethiopian, stamped/ })).toBeVisible()
  await expect(page.getByText("Guest passport.")).toHaveCount(0)
  await cleanup(page)
  await ctx.close()
})

test("on a phone: hold to stamp, a quick stepped review, and filters that survive the map", async ({ browser }) => {
  const { ctx, page } = await device(browser, true)
  await register(page, `phone-${Date.now()}@example.com`)

  // The tab bar is the phone's navigation; the desktop sidebar isn't there.
  const tabs = page.getByRole("navigation", { name: "Main" })
  for (const tab of ["Discover", "Explore", "Passport", "Journal", "Profile"]) await expect(tabs.getByRole("link", { name: tab })).toBeVisible()
  await expect(tabs.getByRole("link", { name: "Discover" })).toHaveAttribute("aria-current", "page")
  await tabs.getByRole("link", { name: "Journal" }).click()
  await expect(tabs.getByRole("link", { name: "Journal" })).toHaveAttribute("aria-current", "page")
  await tabs.getByRole("link", { name: "Discover" }).click()

  // Swiping sideways across a page moves to the neighbouring tab, as in native tabbed apps.
  const cdp = await ctx.newCDPSession(page)
  const swipe = async (x0: number, x1: number) => {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x0, y: 320 }] })
    for (let i = 1; i <= 10; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x0 + ((x1 - x0) * i) / 10, y: 322 }] })
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] })
  }
  await swipe(330, 70)
  await expect(tabs.getByRole("link", { name: "Explore" })).toHaveAttribute("aria-current", "page")
  await swipe(70, 330)
  await expect(tabs.getByRole("link", { name: "Discover" })).toHaveAttribute("aria-current", "page")

  // Location refused: say so, and choosing a neighbourhood still works.
  await page.getByRole("button", { name: "Use my location" }).click()
  await expect(page.getByText(/Location is blocked/)).toBeVisible()
  await page.getByRole("button", { name: /Discovering around/ }).click()
  await page.getByRole("button", { name: "Kensington Market" }).click()
  await expect(page.getByRole("button", { name: /Discovering around Kensington Market/ })).toBeVisible()

  // The tab bar steps aside while typing, so it never covers a field.
  await page.goto("/explore")
  await page.getByRole("searchbox").focus()
  await expect(page.locator('nav[aria-label="Main"]')).toHaveAttribute("aria-hidden", "true")
  await page.getByRole("searchbox").blur()
  await expect(page.locator('nav[aria-label="Main"]')).not.toHaveAttribute("aria-hidden", "true")

  // A place's page has its own action bar; the tabs step away and come back with Back.
  await page.locator('main a[href^="/r/"]').first().click()
  await expect(page.locator('nav[aria-label="Main"]')).toBeHidden()
  await page.goBack()
  await expect(tabs.getByRole("link", { name: "Explore" })).toBeVisible()

  await stampCuisine(page, "thai")
  // Rate it while it's fresh, skip ahead, save with just stars and a note.
  await page.getByRole("radio", { name: "5 stars" }).click()
  await expect(page.getByRole("heading", { name: "What did you try?" })).toBeVisible()
  await page.getByRole("button", { name: /^(Next|Skip)$/ }).click()
  await page.getByRole("button", { name: /^(Next|Skip)$/ }).click()
  await page.getByLabel("Tasting notes").fill("Bright, sour, fiery — the green papaya salad most of all.")
  await page.getByRole("button", { name: /^(Next|Skip)$/ }).click()
  await expect(page.getByRole("radio", { name: /Private/ })).toBeChecked() // reviews start private
  await page.getByRole("button", { name: "Save to journal" }).click()
  await expect(page.getByText("Written into your journal")).toBeVisible()

  await page.goto("/journal")
  await expect(page.getByText("Bright, sour, fiery")).toBeVisible()
  await page.goto("/passport")
  await page.getByRole("tab", { name: /Southeast Asia/ }).click()
  await expect(page.getByRole("link", { name: /Thai, stamped/ })).toBeVisible()

  // Filters live in the URL, so switching to the map and back keeps them.
  await page.goto("/explore?cuisine=japanese&open=1")
  await page.getByRole("radio", { name: "Map" }).click()
  await expect(page.getByRole("region", { name: "Map of restaurants" })).toBeVisible()
  await expect(page).toHaveURL(/cuisine=japanese/)
  await page.getByRole("radio", { name: "List" }).click()
  await expect(page.getByRole("button", { name: "Open now" })).toHaveAttribute("aria-pressed", "true")

  // The filter sheet applies everything at once.
  await page.getByRole("button", { name: /More filters/ }).click()
  await page.getByRole("button", { name: "Up to $$", exact: true }).click()
  await page.getByRole("button", { name: "Show places" }).click()
  await expect(page).toHaveURL(/price=2/)

  // No sideways scrolling anywhere on the main screens.
  for (const path of ["/", "/explore", "/passport", "/journal", "/settings"]) {
    await page.goto(path)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
  }

  await cleanup(page)
  await ctx.close()
})
