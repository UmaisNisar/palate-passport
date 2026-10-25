import { beforeEach, describe, expect, it, vi } from "vitest"
import type { CreateVisitInput } from "./types"

const input = (id: string): CreateVisitInput => ({
  id, restaurantId: "r1", placeName: null, traditionSlug: "thai", visitedOn: "2026-10-24", dishes: [], review: null,
})

describe("offline outbox", () => {
  beforeEach(() => {
    localStorage.clear()
    vi.resetModules()
    vi.restoreAllMocks()
  })

  it("keeps one entry per visit id, so a repeated tap can't queue a duplicate", async () => {
    const { outbox } = await import("./outbox")
    outbox.add("u1", input("a"))
    outbox.add("u1", input("a"))
    expect(outbox.forUser("u1")).toHaveLength(1)
    expect(JSON.parse(localStorage.getItem("pp.outbox.v1")!)).toHaveLength(1)
  })

  it("survives a reload and only flushes the signed-in user's entries", async () => {
    const first = await import("./outbox")
    first.outbox.add("u1", input("a"))
    first.outbox.add("u2", input("b"))
    vi.resetModules()
    const { outbox } = await import("./outbox")
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ visit: {}, entry: null, newStamp: true, replayed: false }), { status: 201 }))
    await outbox.flush("u1")
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(JSON.parse(String(fetch.mock.calls[0][1]!.body)).id).toBe("a")
    expect(outbox.forUser("u1")).toHaveLength(0)
    expect(outbox.forUser("u2")).toHaveLength(1)
  })

  it("keeps entries for a later retry when the network is still down", async () => {
    const { outbox } = await import("./outbox")
    outbox.add("u1", input("a"))
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Failed to fetch"))
    await outbox.flush("u1")
    expect(outbox.forUser("u1")).toHaveLength(1)
    expect(outbox.forUser("u1")[0].error).toBeUndefined()
  })

  it("marks entries the server rejects so they are not retried forever", async () => {
    const { outbox } = await import("./outbox")
    outbox.add("u1", input("a"))
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ title: "Choose a cuisine.", errors: { traditionSlug: ["Choose a cuisine."] } }), { status: 400 }))
    await outbox.flush("u1")
    expect(outbox.forUser("u1")[0].error).toBe("Choose a cuisine.")
  })
})
