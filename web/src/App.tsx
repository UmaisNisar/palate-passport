import { useEffect } from "react"
import { Navigate, Route, Routes, useLocation as useRoute } from "react-router"
import { Toaster } from "sonner"
import { Emblem } from "@/components/layout/Brand"
import { AppShell } from "@/components/layout/AppShell"
import { LocationProvider } from "@/components/LocationPicker"
import { InkDefs } from "@/components/stamp/Stamp"
import { StampProvider } from "@/components/stamp/StampFlow"
import { ErrorState } from "@/components/bits"
import { location } from "@/lib/location"
import { useMe } from "@/lib/queries"
import { useApplyTheme } from "@/lib/theme"
import { ForgotPage, ResetPage, SignInPage, SignUpPage, WelcomePage } from "@/pages/auth"
import { DiscoverPage } from "@/pages/DiscoverPage"
import { ExplorePage } from "@/pages/ExplorePage"
import { JournalPage } from "@/pages/JournalPage"
import { PassportPage } from "@/pages/PassportPage"
import { RestaurantPage } from "@/pages/RestaurantPage"
import { SettingsPage } from "@/pages/SettingsPage"
import { TraditionPage } from "@/pages/TraditionPage"

function Splash() {
  return (
    <div className="grid min-h-dvh place-items-center bg-cover" aria-busy="true" aria-label="Loading">
      <Emblem className="size-16 animate-pulse" />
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

  if (me.isLoading) return <Splash />
  if (me.isError && me.data === undefined)
    return (
      <div className="grid min-h-dvh place-items-center">
        <ErrorState message="We can't reach Palate Passport right now. Check your connection — your stamps are safe on the server." onRetry={() => me.refetch()} />
      </div>
    )
  if (!me.data) return <Navigate to="/welcome" replace state={{ next: route.pathname }} />
  return <AppShell />
}

export default function App() {
  const { data: me } = useMe()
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
          position="bottom-center"
          offset={88}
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
