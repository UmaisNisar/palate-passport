import { InstallSection } from "@/components/InstallPrompt"
import { Emblem } from "@/components/layout/Brand"
import { RegionProgress } from "@/components/layout/RegionProgress"
import { formatInstant, plural } from "@/lib/format"
import { useMe, usePassport } from "@/lib/queries"
import { Account, Appearance, Data, Discovery, GuestUpgrade, Privacy } from "@/pages/SettingsPage"

/** Profile on a phone: the holder's card from the passport, then the same settings as on desktop. */
export function MobileProfile() {
  const { data: me } = useMe()
  const { data: passport } = usePassport()
  if (!me) return null
  const name = me.isGuest ? "Guest traveller" : me.displayName
  return (
    <div className="mx-auto max-w-2xl">
      <section className="relative overflow-hidden bg-cover px-5 pb-6 text-cover-ink" style={{ paddingTop: "calc(env(safe-area-inset-top) + 24px)" }} aria-label="Passport holder">
        <div className="guilloche pointer-events-none absolute inset-0 opacity-60" aria-hidden />
        <div className="relative flex items-center gap-4">
          <span className="grid size-16 shrink-0 place-items-center rounded-full border border-gold/60 font-display text-[28px] text-gold" aria-hidden>
            {name.slice(0, 1).toUpperCase()}
          </span>
          <div className="min-w-0">
            <div className="font-mono text-[10px] tracking-[0.16em] text-gold uppercase">Passport holder</div>
            <h1 className="truncate font-display text-[26px] leading-tight text-cover-ink italic" style={{ fontVariationSettings: '"SOFT" 100, "WONK" 1' }}>
              {name}
            </h1>
            <p className="truncate text-[13px] text-cover-muted">{me.isGuest ? "Saved in this browser only" : `${me.email} · since ${formatInstant(me.createdAt)}`}</p>
          </div>
          <Emblem className="ml-auto size-9 shrink-0 opacity-70" />
        </div>
        <dl className="relative mt-6 grid grid-cols-3 gap-2 border-t border-cover-ink/10 pt-4">
          {(
            [
              ["Stamps", passport?.stamped ?? 0],
              ["Countries", passport?.countries ?? 0],
              ["Regions", passport?.regions ?? 0],
            ] as const
          ).map(([l, n]) => (
            <div key={l}>
              <dt className="font-mono text-[10px] tracking-[0.14em] text-cover-muted uppercase">{l}</dt>
              <dd className="font-display text-[28px] leading-tight tabular">{n}</dd>
            </div>
          ))}
        </dl>
        <RegionProgress className="relative mt-3" track="color-mix(in srgb, var(--cover-ink) 14%, transparent)" />
        <p className="relative mt-2 text-[12.5px] text-cover-muted">{passport ? `${plural(passport.stamped, "tradition")} of ${passport.total}` : " "}</p>
      </section>
      <div className="space-y-11 px-4 pt-8">
        {me.isGuest ? <GuestUpgrade /> : <Account me={me} />}
        <Discovery me={me} />
        <Appearance me={me} />
        <InstallSection />
        <Privacy me={me} />
        <Data me={me} />
      </div>
    </div>
  )
}
