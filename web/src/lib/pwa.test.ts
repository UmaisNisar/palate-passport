import { describe, expect, it } from "vitest"
import { detectInstallWay, readyToAskInstall, shareIsInMenu, type InstallEnv } from "./pwa"

const IOS_18 = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"
// Safari 26 keeps reporting the OS as 18_6; only Version/ moves on.
const IOS_26 = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1"
const ANDROID_CHROME = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36"
const ANDROID_FIREFOX = "Mozilla/5.0 (Android 15; Mobile; rv:140.0) Gecko/140.0 Firefox/140.0"
const MAC_SAFARI = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15"

const env = (ua: string, more: Partial<InstallEnv> = {}): InstallEnv => ({ ua, maxTouchPoints: 0, standalone: false, installed: false, hasPrompt: false, ...more })

describe("detectInstallWay", () => {
  it("prefers the browser's own prompt when it has offered one", () => {
    expect(detectInstallWay(env(ANDROID_CHROME, { hasPrompt: true }))).toBe("prompt")
  })
  it("points Android browsers at their menu when there's no prompt", () => {
    expect(detectInstallWay(env(ANDROID_CHROME))).toBe("android")
    expect(detectInstallWay(env(ANDROID_FIREFOX))).toBe("menu")
  })
  it("explains Share on iPhone, and on an iPad that calls itself a Mac", () => {
    expect(detectInstallWay(env(IOS_26))).toBe("ios")
    expect(detectInstallWay(env(MAC_SAFARI, { maxTouchPoints: 5 }))).toBe("ios")
    expect(detectInstallWay(env(MAC_SAFARI))).toBeNull()
  })
  it("offers nothing once installed", () => {
    expect(detectInstallWay(env(ANDROID_CHROME, { hasPrompt: true, installed: true }))).toBeNull()
    expect(detectInstallWay(env(IOS_26, { standalone: true }))).toBeNull()
  })
})

describe("shareIsInMenu", () => {
  it("is true from Safari 26, whatever the frozen OS version says", () => {
    expect(shareIsInMenu(IOS_26)).toBe(true)
    expect(shareIsInMenu(IOS_18)).toBe(false)
  })
})

describe("readyToAskInstall", () => {
  it("waits for a second visit or a first stamp", () => {
    expect(readyToAskInstall({ visits: 1, earned: false, way: "prompt", guest: false })).toBe(false)
    expect(readyToAskInstall({ visits: 2, earned: false, way: "prompt", guest: false })).toBe(true)
    expect(readyToAskInstall({ visits: 1, earned: true, way: "android", guest: false })).toBe(true)
  })
  it("never asks a guest on iOS, whose passport wouldn't survive the move to the home screen", () => {
    expect(readyToAskInstall({ visits: 5, earned: true, way: "ios", guest: true })).toBe(false)
    expect(readyToAskInstall({ visits: 5, earned: true, way: "ios", guest: false })).toBe(true)
  })
  it("never asks where installing isn't possible", () => {
    expect(readyToAskInstall({ visits: 5, earned: true, way: null, guest: false })).toBe(false)
  })
})
