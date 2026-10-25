import { describe, expect, it, vi } from "vitest"
import { act, fireEvent, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { HoldToStamp } from "./kit"
import { ReviewFlow, type ReviewTarget } from "./ReviewFlow"

describe("HoldToStamp", () => {
  it("doesn't stamp on a brief touch", async () => {
    const onConfirm = vi.fn()
    render(<HoldToStamp onConfirm={onConfirm}>Press and hold to stamp</HoldToStamp>)
    const button = screen.getByRole("button", { name: "Press and hold to stamp" })
    fireEvent.pointerDown(button, { button: 0, pointerId: 1 })
    await act(() => new Promise((r) => setTimeout(r, 120)))
    fireEvent.pointerUp(button, { pointerId: 1 })
    await act(() => new Promise((r) => setTimeout(r, 700)))
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it("stamps straight away from the keyboard or a screen reader", () => {
    const onConfirm = vi.fn()
    render(<HoldToStamp onConfirm={onConfirm}>Press and hold to stamp</HoldToStamp>)
    fireEvent.click(screen.getByRole("button"), { detail: 0 })
    expect(onConfirm).toHaveBeenCalledTimes(1)
  })
})

const target: ReviewTarget = {
  visitId: "v-draft-test",
  placeName: "Banh Mi Boys",
  restaurantId: "r-1",
  traditionSlug: "vietnamese",
  visitedOn: "2026-10-20",
  dishes: [],
  version: 1,
  review: null,
  photos: [],
  suggestions: ["Banh mi", "Pho"],
}

function renderFlow() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <ReviewFlow target={target} onCancel={() => {}} onSaved={() => {}} />
    </QueryClientProvider>,
  )
}

describe("ReviewFlow", () => {
  it("starts with only the stars, and keeps an unsaved draft on this device", async () => {
    localStorage.clear()
    const first = renderFlow()
    expect(screen.getByRole("heading", { name: /How was/ })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Tap a star to begin" })).toBeDisabled()

    await userEvent.click(screen.getByRole("radio", { name: "4 stars" }))
    await screen.findByRole("heading", { name: "What did you try?" })
    await userEvent.click(screen.getByRole("button", { name: "Banh mi" }))
    await act(() => new Promise((r) => setTimeout(r, 400)))
    first.unmount()

    // Coming back later picks up exactly where it was left.
    renderFlow()
    expect(screen.getByText("Picked up your unsaved draft.")).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "What did you try?" })).toBeInTheDocument()
    expect(screen.getAllByRole("button", { name: /Banh mi/ })[0]).toHaveAttribute("aria-pressed", "true")
  })
})
