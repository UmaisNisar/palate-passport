import { describe, expect, it } from "vitest"
import { photosFor, pickPhoto, sized } from "./photos"

describe("cuisine photos", () => {
  it("credits every photo and only uses freely licensed Commons files", () => {
    const ethiopian = photosFor("ethiopian")
    expect(ethiopian.length).toBeGreaterThan(0)
    for (const p of ethiopian) {
      expect(p.src).toMatch(/^https:\/\/(upload|thumb)\.wikimedia\.org\//)
      expect(p.author).not.toBe("")
      expect(p.license).not.toMatch(/fair use|non-free/i)
      expect(p.page).toMatch(/commons\.wikimedia\.org/)
    }
  })

  it("picks the same photo for the same restaurant every time", () => {
    expect(pickPhoto("chinese", "r-123")).toEqual(pickPhoto("chinese", "r-123"))
  })

  it("borrows the parent cuisine's photos when a tradition has none, and admits when there are none at all", () => {
    expect(photosFor("goan")).toEqual([])
    expect(photosFor("goan", "indian")).toEqual(photosFor("indian"))
    expect(pickPhoto("no-such-cuisine")).toBeNull()
  })

  it("asks Commons for a smaller thumbnail on small frames", () => {
    expect(sized("https://upload.wikimedia.org/a/960px-B.jpg", 330)).toBe("https://upload.wikimedia.org/a/330px-B.jpg")
  })
})
