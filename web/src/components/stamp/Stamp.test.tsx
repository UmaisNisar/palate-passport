import { describe, expect, it } from "vitest"
import { render } from "@testing-library/react"
import { Stamp, stampDate } from "./Stamp"

describe("Stamp", () => {
  it("prints the date on an inked stamp at its stored angle", () => {
    const { container, getByRole } = render(<Stamp word="SICHUAN" motif="chili" region="east-asia" date="2026-03-14" rotation={-9} title="Sichuan stamp" />)
    expect(getByRole("img", { name: "Sichuan stamp" })).toBeInTheDocument()
    expect(container.textContent).toContain("SICHUAN")
    expect(container.textContent).toContain("14 MAR 2026")
    expect((container.querySelector("svg") as SVGElement).style.transform).toBe("rotate(-9deg)")
  })
  it("leaves blank stamps unrotated and marked as not yet visited", () => {
    const { container } = render(<Stamp word="THAI" motif="leaf" region="southeast-asia" variant="blank" rotation={12} />)
    expect(container.textContent).toContain("NOT YET VISITED")
    expect((container.querySelector("svg") as SVGElement).style.transform).toBe("")
  })
  it("formats dates in passport style", () => expect(stampDate("2026-10-04")).toBe("04 OCT 2026"))
})
