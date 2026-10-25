import { useEffect } from "react"
import { useMediaQuery } from "./hooks"

export type ThemePref = "light" | "dark" | "system"
const KEY = "pp.theme"

export function storedTheme(): ThemePref {
  try {
    const t = localStorage.getItem(KEY)
    if (t === "light" || t === "dark" || t === "system") return t
  } catch {
    /* ignore */
  }
  return "system"
}

export function rememberTheme(t: ThemePref) {
  try {
    localStorage.setItem(KEY, t)
  } catch {
    /* ignore */
  }
}

/** Applies the theme class; the account preference wins once signed in. */
export function useApplyTheme(pref: ThemePref | undefined) {
  const systemDark = useMediaQuery("(prefers-color-scheme: dark)")
  const effective = pref ?? storedTheme()
  const dark = effective === "dark" || (effective === "system" && systemDark)
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark)
    // The browser bar (and an installed app's status bar) takes the page's paper colour.
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#0e1522" : "#f3ede1")
    if (pref) rememberTheme(pref)
  }, [dark, pref])
  return dark
}
