import { useEffect, useState } from "react"
import { Navigate, Route, Routes, useLocation as useRoute } from "react-router"
import { Toaster } from "sonner"
import { Emblem } from "@/components/layout/Brand"
import { AppShell } from "@/components/layout/AppShell"
import { LocationProvider } from "@/components/LocationPicker"
import { InkDefs } from "@/components/stamp/Stamp"
import { StampProvider } from "@/components/stamp/StampFlow"
import { ErrorState } from "@/components/bits"
import { InstallPrompt } from "@/components/InstallPrompt"
import { location } from "@/lib/location"
import { hadSession, useMe } from "@/lib/queries"
import { useIsDesktop } from "@/lib/hooks"
import { useApplyTheme } from "@/lib/theme"
import { ForgotPage, ResetPage, SignInPage, SignUpPage, WelcomePage } from "@/pages/auth"
import { DiscoverPage } from "@/pages/DiscoverPage"
import { ExplorePage } from "@/pages/ExplorePage"
import { JournalPage } from "@/pages/JournalPage"
import { PassportPage } from "@/pages/PassportPage"
import { RestaurantPage } from "@/pages/RestaurantPage"
import { SettingsPage } from "@/pages/SettingsPage"
import { TraditionPage } from "@/pages/TraditionPage"

/** First load. If the server is still waking up, say so instead of spinning silently. */
function Splash() {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 2500)
    return () => clearTimeout(t)
  }, [])
  return (
    <div className="grid min-h-dvh place-items-center bg-cover px-6 text-cover-ink" aria-busy="true">
      <div className="flex w-full max-w-sm flex-col items-center text-center">
        <Emblem className="size-16 animate-pulse" />
        <div className={`mt-8 h-[120px] transition-opacity duration-500 ${slow ? "opacity-100" : "opacity-0"}`} role="status" aria-live="polite">
          <p className="font-display text-[22px] italic" style={{ fontVariationSettings: '"SOFT" 100, "WONK" 1' }}>
            Waking up the kitchen…
          </p>
          <p className="mt-2 text-[14px] text-cover-muted">The server naps when no one is around. The first visit after a quiet spell can take up to a minute — we'll keep trying.</p>
          <div className="mx-auto mt-5 h-0.5 w-40 overflow-hidden rounded-full bg-cover-ink/15">
            <div className="h-full w-1/3 animate-[pp-wake_1.4s_ease-in-out_infinite] rounded-full bg-gold" />
          </div>
        </div>
      </div>
    </div>
  )
}

/** Everything inside needs a passport — a guest one or an account. */
function RequireSession() {
  const me = useMe()
  const route = useRoute()

  // A saved home area follows the account to every device.
  const home = me.data?.preferences
  useEffect(() => {
    if (home?.homeLat != null && home.homeLng != null && !location.hasChosen())
      location.setPlace({ label: home.homeLabel?.split(",")[0] ?? "Home", detail: "Home", lat: home.homeLat, lng: home.homeLng }, "home")
  }, [home?.homeLat, home?.homeLng, home?.homeLabel])

  // Returning visitors see the app shell straight away; it fills in as the server answers.
  if (me.isLoading) return hadSession() ? <AppShell /> : <Splash />
  if (me.isError && me.data === undefined)
    return (
      <div className="grid min-h-dvh place-items-center">
        <ErrorState message="We can't reach Palate Passport right now. Check your connection — your stamps are safe on the server." onRetry={() => me.refetch()} />
      </div>
    )
  if (!me.data) return <Navigate to="/welcome" replace state={{ next: route.pathname }} />
  return (
    <>
      <AppShell />
      <InstallPrompt />
    </>
  )
}

export default function App() {
  const { data: me } = useMe()
  const desktop = useIsDesktop()
  useApplyTheme(me?.preferences.theme)
  return (
    <StampProvider>
      <LocationProvider>
        <InkDefs />
        <Routes>
          <Route path="/welcome" element={<WelcomePage />} />
          <Route path="/signin" element={<SignInPage />} />
          <Route path="/signup" element={<SignUpPage />} />
          <Route path="/forgot" element={<ForgotPage />} />
          <Route path="/reset-password" element={<ResetPage />} />
          <Route element={<RequireSession />}>
            <Route index element={<DiscoverPage />} />
            <Route path="/explore" element={<ExplorePage />} />
            <Route path="/r/:id" element={<RestaurantPage />} />
            <Route path="/passport" element={<PassportPage />} />
            <Route path="/cuisine/:slug" element={<TraditionPage />} />
            <Route path="/journal" element={<JournalPage />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <Toaster
          // On phones the bottom belongs to the thumb (tab bar, action bars, sheet footers), so news arrives at the top.
          position={desktop ? "bottom-center" : "top-center"}
          offset={desktop ? 32 : 12}
          mobileOffset={{ top: "calc(env(safe-area-inset-top) + 10px)", left: 12, right: 12 }}
          style={{ pointerEvents: "auto", zIndex: 60 }}
          toastOptions={{
            classNames: {
              toast: "!bg-ink !text-paper !border-none !rounded-xl !font-sans !shadow-[0_18px_40px_-20px_rgb(0_0_0/0.6)]",
              description: "!text-paper/75",
              actionButton: "!bg-transparent !text-gold !font-semibold",
            },
          }}
        />
      </LocationProvider>
    </StampProvider>
  )
}
