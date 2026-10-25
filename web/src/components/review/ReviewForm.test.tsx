import { useState } from "react"
import { describe, expect, it } from "vitest"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { ReviewForm, emptyReview, type ReviewDraft } from "./ReviewForm"

function Harness({ initialPublic = false, onDraft }: { initialPublic?: boolean; onDraft: (d: ReviewDraft) => void }) {
  const [d, setD] = useState(emptyReview(initialPublic))
  onDraft(d)
  return <ReviewForm draft={d} onChange={setD} />
}

describe("ReviewForm", () => {
  it("starts private and makes the public consequence explicit when switched", async () => {
    let draft: ReviewDraft | null = null
    render(<Harness onDraft={(d) => (draft = d)} />)
    expect(draft!.visibility).toBe("private")
    expect(screen.getByLabelText(/Private/)).toBeChecked()
    expect(screen.queryByText(/will be visible to anyone/)).not.toBeInTheDocument()

    await userEvent.click(screen.getByText("Public"))
    expect(draft!.visibility).toBe("public")
    expect(screen.getByText(/will be visible to anyone viewing this restaurant/)).toBeInTheDocument()
  })

  it("records a star rating and lets the same star clear it", async () => {
    let draft: ReviewDraft | null = null
    render(<Harness onDraft={(d) => (draft = d)} />)
    const four = screen.getAllByRole("radio", { name: "4 stars" })[0]
    await userEvent.click(four)
    expect(draft!.overall).toBe(4)
    await userEvent.click(four)
    expect(draft!.overall).toBe(0)
  })
})
