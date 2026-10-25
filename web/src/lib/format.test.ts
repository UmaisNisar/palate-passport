import { describe, expect, it } from "vitest"
import { distance, parseDay, plural, price, walkTime } from "./format"
import { qs } from "./api"

describe("format", () => {
  it("rounds distances the way people talk about them", () => {
    expect(distance(0.03)).toBe("50 m")
    expect(distance(0.42)).toBe("400 m")
    expect(distance(1.26)).toBe("1.3 km")
    expect(distance(14.6)).toBe("15 km")
    expect(distance(null)).toBeNull()
  })
  it("only offers walking times for walkable distances", () => {
    expect(walkTime(0.8)).toBe("12 min walk")
    expect(walkTime(5)).toBeNull()
  })
  it("parses calendar days without timezone drift", () => {
    const d = parseDay("2026-01-01")
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2026, 0, 1])
  })
  it("pluralises and prices", () => {
    expect(plural(1, "country", "countries")).toBe("1 country")
    expect(plural(3, "visit")).toBe("3 visits")
    expect(price(2)).toBe("$$")
    expect(price(null)).toBeNull()
  })
  it("builds query strings without empty values", () => {
    expect(qs({ a: 1, b: "", c: undefined, d: ["x", "y"], e: false })).toBe("?a=1&d=x%2Cy&e=false")
  })
})
