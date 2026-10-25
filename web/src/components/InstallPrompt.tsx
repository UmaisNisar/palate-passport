import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react"
import { useLocation as useRoute } from "react-router"
import { AnimatePresence, motion } from "motion/react"
import { ChevronRight, EllipsisVertical, X } from "lucide-react"
import { Panel } from "@/components/Panel"
import { Button } from "@/components/ui/button"
import { useIsDesktop, useReducedMotion } from "@/lib/hooks"
import {
  countVisit,
  installMomentEarned,
  installSnoozed,
  isStandalone,
  promptInstall,
  readyToAskInstall,
  shareIsInMenu,
  snoozeInstall,
  useInstalledNow,
  useInstallWay,
  type InstallWay,
} from "@/lib/pwa"
import { useMe } from "@/lib/queries"
import { cn } from "@/lib/utils"

const noSubscribe = () => () => {}

/**
 * "Add Palate Passport to your Home Screen" — asked once, at a calm moment: on Discover, a few
 * seconds in, with nothing else open, and only once the app has earned it (a first stamp, or a
 * return visit). "Not now" means not for two weeks; Profile always has the same thing as a row.
 */
export function InstallPrompt() {
  const way = useInstallWay()
  const route = useRoute()
  const desktop = useIsDesktop()
  const reduced = useReducedMotion()
  const { data: me } = useMe()
  const wasSnoozed = useSyncExternalStore(noSubscribe, () => installSnoozed(), () => true)
  const [visits, setVisits] = useState(0)
  const [ready, setReady] = useState(false)
  const [closed, setClosed] = useState(false)

  useEffect(() => {
    const n = countVisit()
    const t = window.setTimeout(() => {
      setVisits(n)
      // Never on top of something the person is in the middle of.
      setReady(!document.querySelector('[role="dialog"]'))
    }, 3500)
    return () => window.clearTimeout(t)
  }, [])

  const dismiss = () => {
    setClosed(true)
    snoozeInstall()
  }
  const show =
    ready && !closed && !wasSnoozed && !!me && route.pathname === "/" && readyToAskInstall({ visits, earned: installMomentEarned(), way, guest: me.isGuest })

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          key="install"
          role="dialog"
          aria-label="Install Palate Passport"
          initial={reduced ? { opacity: 0 } : { opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduced ? { opacity: 0 } : { opacity: 0, y: 16, transition: { duration: 0.18 } }}
          transition={{ type: "spring", stiffness: 420, damping: 36 }}
          className={cn(
            "fixed z-40 overflow-hidden rounded-2xl border border-rule bg-ivory p-4 shadow-[0_24px_60px_-24px_rgb(var(--shadow-ink)/0.55)]",
            desktop ? "right-6 bottom-6 w-[380px]" : "inset-x-3",
          )}
          style={desktop ? undefined : { bottom: "calc(60px + env(safe-area-inset-bottom) + 12px)" }}
        >
          <div className="guilloche pointer-events-none absolute inset-0 opacity-50" aria-hidden />
          <button type="button" onClick={dismiss} aria-label="Not now" className="absolute top-1 right-1 grid size-11 place-items-center rounded-full text-ink-3 hover:text-ink">
            <X className="size-[18px]" />
          </button>
          <div className="relative flex gap-3.5 pr-8">
            <img src="/apple-touch-icon.png" alt="" className="size-12 shrink-0 rounded-[12px]" />
            <div className="min-w-0">
              <p className="font-display text-[18px] leading-tight">{desktop ? "Install Palate Passport" : "Keep your passport on your Home Screen"}</p>
              <p className="mt-1 text-[14px] leading-snug text-ink-2">
                <InstallSteps way={way} desktop={desktop} />
              </p>
            </div>
          </div>
          <div className="relative mt-3.5 flex justify-end gap-2">
            {way === "prompt" ? (
              <>
                <Button variant="ghost" className="h-11" onClick={dismiss}>
                  Not now
                </Button>
                <Button
                  className="h-11"
                  onClick={async () => {
                    if (await promptInstall()) setClosed(true)
                    else dismiss()
                  }}
                >
                  {desktop ? "Install" : "Add to Home Screen"}
                </Button>
              </>
            ) : (
              <Button variant="outline" className="h-11" onClick={dismiss}>
                Got it
              </Button>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

const B = ({ children }: { children: ReactNode }) => <b className="font-semibold text-ink">{children}</b>
const Menu = () => <EllipsisVertical aria-label="the menu button" className="inline size-[15px] -translate-y-px" strokeWidth={2.25} />

/** One sentence on how — the honest version for each browser. */
export function InstallSteps({ way, desktop }: { way: InstallWay; desktop: boolean }) {
  if (way === "ios")
    return shareIsInMenu(navigator.userAgent) ? (
      <>
        Tap <MoreGlyph />, then <B>Share</B>, then <B>Add to Home Screen</B>.
      </>
    ) : (
      <>
        Tap <ShareGlyph /> <B>Share</B>, then <B>Add to Home Screen</B>.
      </>
    )
  if (way === "android")
    return (
      <>
        Open the menu <Menu />, then <B>Add to Home screen</B> or <B>Install app</B>.
      </>
    )
  if (way === "menu")
    return (
      <>
        Open the menu <Menu />, then <B>Install</B>.
      </>
    )
  return desktop ? <>Opens in its own window, and starts even without a connection.</> : <>Opens full screen like an app, and starts even without a connection.</>
}

function InstallStepList({ way, desktop }: { way: InstallWay; desktop: boolean }) {
  let steps: ReactNode[]
  if (way === "ios" && shareIsInMenu(navigator.userAgent))
    steps = [
      <>
        Tap <MoreGlyph /> in Safari's toolbar, then <B>Share</B>.
      </>,
      <>
        Scroll down and choose <B>Add to Home Screen</B>.
      </>,
      <>
        Keep <B>Open as Web App</B> on, then tap <B>Add</B>.
      </>,
    ]
  else if (way === "ios")
    steps = [
      <>
        Tap <ShareGlyph /> <B>Share</B> in Safari's toolbar.
      </>,
      <>
        Choose <B>Add to Home Screen</B>, then tap <B>Add</B>.
      </>,
    ]
  else if (way === "android" || way === "menu")
    steps = [
      <>
        Open the browser menu <Menu />.
      </>,
      way === "menu" ? (
        <>
          Choose <B>Install</B>.
        </>
      ) : (
        <>
          Choose <B>Add to Home screen</B> or <B>Install app</B>, then confirm.
        </>
      ),
    ]
  else if (!desktop)
    steps = [
      <>
        Open your browser's menu and look for <B>Add to Home Screen</B> or <B>Install</B>.
      </>,
    ]
  else
    steps = [
      <>
        <B>Chrome or Edge:</B> choose <B>Install</B> from the address bar or the browser menu.
      </>,
      <>
        <B>Safari on a Mac:</B> choose <B>File › Add to Dock</B>.
      </>,
    ]
  return (
    <ol className="divide-y divide-rule overflow-hidden rounded-xl border border-rule bg-ivory">
      {steps.map((s, i) => (
        <li key={i} className="flex items-start gap-3 px-4 py-3 text-[15px] leading-snug text-ink-2">
          <span className="mt-px grid size-6 shrink-0 place-items-center rounded-full border border-gold/60 font-mono text-[12px] text-gold">{i + 1}</span>
          <span className="min-w-0 pt-0.5">{s}</span>
        </li>
      ))}
    </ol>
  )
}

/** Safari's share icon, so the instruction points at something recognisable. */
function ShareGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="inline-block size-[15px] -translate-y-[2px] text-terracotta" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 15V3m0 0L8 7m4-4 4 4" />
      <path d="M8 10H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2h-2" />
    </svg>
  )
}

/** Safari 26's ••• button. The picture is the instruction, so it has a spoken name. */
function MoreGlyph() {
  return (
    <>
      <svg viewBox="0 0 24 24" className="inline-block size-[16px] -translate-y-[2px] text-terracotta" fill="currentColor" aria-hidden>
        <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="1.75" />
        <circle cx="7.5" cy="12" r="1.4" />
        <circle cx="12" cy="12" r="1.4" />
        <circle cx="16.5" cy="12" r="1.4" />
      </svg>
      <span className="sr-only">the More button</span>
    </>
  )
}

/**
 * Profile's "App" section: installs in one tap where the browser allows it and explains the
 * steps where it doesn't. Not shown inside the installed app.
 */
export function InstallSection() {
  const way = useInstallWay()
  const installed = useInstalledNow()
  const desktop = useIsDesktop()
  const [help, setHelp] = useState(false)
  const standalone = useSyncExternalStore(noSubscribe, isStandalone, () => false)
  if (installed || standalone) return null
  return (
    <section>
      <h2 className="display-md">App</h2>
      <p className="mt-1 text-[14px] text-ink-2">Keep the passport one tap away. It opens like an app and starts even without a connection.</p>
      <div className="mt-5 overflow-hidden rounded-xl border border-rule bg-ivory">
        <button
          type="button"
          onClick={async () => {
            if (way === "prompt") await promptInstall()
            else setHelp(true)
          }}
          className="flex min-h-[64px] w-full items-center gap-3.5 px-5 py-3 text-left transition-colors hover:bg-paper-2/50"
        >
          <img src="/apple-touch-icon.png" alt="" className="size-9 rounded-[9px]" />
          <span className="min-w-0 flex-1">
            <span className="block text-[14.5px] font-medium">{desktop ? "Install Palate Passport" : "Add to Home Screen"}</span>
            <span className="block text-[13px] text-ink-3">{way === "prompt" ? "One tap — your browser asks to confirm." : "Takes two taps from the browser's menu."}</span>
          </span>
          {way === "prompt" ? <span className="text-[14px] font-semibold text-terracotta-deep">Install</span> : <ChevronRight className="size-[18px] shrink-0 text-ink-3" />}
        </button>
      </div>
      <Panel open={help} onOpenChange={setHelp} title={desktop ? "Install Palate Passport" : "Add to Home Screen"} height="medium" footer={<Button size="lg" className="w-full" onClick={() => setHelp(false)}>Done</Button>}>
        <InstallStepList way={way} desktop={desktop} />
        {way === "ios" && <p className="mt-4 text-[13px] text-ink-3">The Home Screen app keeps its own sign-in, so sign in once there. Your passport is the same everywhere.</p>}
        {desktop && way === null && <p className="mt-4 text-[13px] text-ink-3">If you don't see the option, Palate Passport may already be installed on this device.</p>}
      </Panel>
    </section>
  )
}
