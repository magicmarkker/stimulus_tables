import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { Application } from "@hotwired/stimulus"
import GridResizeController from "./grid_resize_controller.js"

// Wait a tick so Stimulus can attach controllers after Application.start().
const tick = () => new Promise((r) => setTimeout(r, 0))

// Fixture mirrors the partial: a header rowgroup with two columnheader cells,
// each carrying a `.st-grid__resize-handle`. The body rowgroup carries two
// rows of matching `data-grid-column` cells so we can verify the controller
// also resizes body cells (not just the header).
const fixture = `
  <div class="st-grid">
    <div id="header"
         class="st-grid__header"
         role="rowgroup"
         data-controller="grid-resize">
      <div class="st-grid__header-row" role="row">
        <div id="col-name"
             role="columnheader"
             data-grid-column="name"
             class="st-grid__cell st-grid__cell--header"
             style="width: 220px;">
          <span class="st-grid__header-label">Name</span>
          <span id="handle-name" class="st-grid__resize-handle" aria-hidden="true"></span>
        </div>
        <div id="col-total"
             role="columnheader"
             data-grid-column="total"
             class="st-grid__cell st-grid__cell--header"
             style="width: 120px;">
          <span class="st-grid__header-label">Total</span>
          <span id="handle-total" class="st-grid__resize-handle" aria-hidden="true"></span>
        </div>
      </div>
    </div>

    <div class="st-grid__rows" role="rowgroup">
      <div class="st-grid__row" role="row">
        <div id="cell-name-0" role="gridcell" data-grid-column="name" style="width: 220px;">Acme</div>
        <div id="cell-total-0" role="gridcell" data-grid-column="total" style="width: 120px;">$10</div>
      </div>
      <div class="st-grid__row" role="row">
        <div id="cell-name-1" role="gridcell" data-grid-column="name" style="width: 220px;">Beta</div>
        <div id="cell-total-1" role="gridcell" data-grid-column="total" style="width: 120px;">$20</div>
      </div>
    </div>
  </div>
`

let application

// jsdom returns 0×0 for getBoundingClientRect — spoof per element so the
// controller can read a meaningful starting width on mousedown.
const stubBoundingRect = (el, width) => {
  Object.defineProperty(el, "getBoundingClientRect", {
    configurable: true,
    value: () => ({
      width,
      height: 40,
      top: 0,
      left: 0,
      right: width,
      bottom: 40,
      x: 0,
      y: 0,
      toJSON() {
        return {}
      },
    }),
  })
}

const mouseDown = (el, clientX) => {
  el.dispatchEvent(
    new MouseEvent("mousedown", { bubbles: true, cancelable: true, clientX })
  )
}

const mouseMove = (clientX) => {
  document.dispatchEvent(
    new MouseEvent("mousemove", { bubbles: true, cancelable: true, clientX })
  )
}

const mouseUp = (clientX) => {
  document.dispatchEvent(
    new MouseEvent("mouseup", { bubbles: true, cancelable: true, clientX })
  )
}

beforeEach(() => {
  document.body.innerHTML = fixture
  // The controller reads the header's width on mousedown — pin it.
  stubBoundingRect(document.getElementById("col-name"), 220)
  stubBoundingRect(document.getElementById("col-total"), 120)
  application = Application.start()
  application.register("grid-resize", GridResizeController)
})

afterEach(() => {
  // End any in-flight drag so its document-level mousemove/mouseup listeners
  // don't leak into the next test. Tests that mousedown without mouseup
  // (e.g. preventDefault assertion) would otherwise leave the prior
  // controller instance wired to document and the next test's mousemove
  // would still trigger _applyWidth on stale state.
  mouseUp(0)
  application.stop()
  document.body.innerHTML = ""
  document.body.classList.remove("st-grid--resizing")
  vi.useRealTimers()
})

const getController = () => {
  const el = document.getElementById("header")
  return application.getControllerForElementAndIdentifier(el, "grid-resize")
}

describe("grid_resize_controller — connection", () => {
  it("connects without error", async () => {
    await tick()
    expect(getController()).toBeTruthy()
  })
})

describe("grid_resize_controller — drag start", () => {
  it("mousedown on a resize handle adds the body resizing class", async () => {
    await tick()

    mouseDown(document.getElementById("handle-name"), 220)

    expect(document.body.classList.contains("st-grid--resizing")).toBe(true)
  })

  it("mousedown on a non-resize-handle element does NOT start a drag", async () => {
    await tick()

    // Click on the header label, not the handle.
    const label = document.querySelector("#col-name .st-grid__header-label")
    mouseDown(label, 220)

    expect(document.body.classList.contains("st-grid--resizing")).toBe(false)

    // And a subsequent mousemove must NOT mutate widths.
    mouseMove(300)
    expect(document.getElementById("col-name").style.width).toBe("220px")
  })

  it("calls preventDefault on mousedown to suppress text selection", async () => {
    await tick()

    const handle = document.getElementById("handle-name")
    const event = new MouseEvent("mousedown", {
      bubbles: true,
      cancelable: true,
      clientX: 220,
    })
    handle.dispatchEvent(event)

    expect(event.defaultPrevented).toBe(true)
  })
})

describe("grid_resize_controller — drag mousemove", () => {
  it("updates the columnheader's style.width as the cursor moves", async () => {
    await tick()

    mouseDown(document.getElementById("handle-name"), 220)
    mouseMove(280) // delta +60

    expect(document.getElementById("col-name").style.width).toBe("280px")
  })

  it("updates ALL body cells with the matching data-grid-column", async () => {
    await tick()

    mouseDown(document.getElementById("handle-name"), 220)
    mouseMove(300) // delta +80 → 300px

    expect(document.getElementById("cell-name-0").style.width).toBe("300px")
    expect(document.getElementById("cell-name-1").style.width).toBe("300px")
  })

  it("does NOT touch cells from other columns", async () => {
    await tick()

    mouseDown(document.getElementById("handle-name"), 220)
    mouseMove(300)

    // total column (and its body cells) keep their original widths.
    expect(document.getElementById("col-total").style.width).toBe("120px")
    expect(document.getElementById("cell-total-0").style.width).toBe("120px")
    expect(document.getElementById("cell-total-1").style.width).toBe("120px")
  })

  it("respects the minWidth value (clamps when dragging past min)", async () => {
    await tick()

    mouseDown(document.getElementById("handle-name"), 220)
    mouseMove(0) // delta -220 → would yield 0, clamps to 60.

    expect(document.getElementById("col-name").style.width).toBe("60px")
    expect(document.getElementById("cell-name-0").style.width).toBe("60px")
  })

  it("ignores mousemoves before any mousedown", async () => {
    await tick()

    mouseMove(300)

    expect(document.getElementById("col-name").style.width).toBe("220px")
    expect(document.body.classList.contains("st-grid--resizing")).toBe(false)
  })
})

describe("grid_resize_controller — drag end", () => {
  it("mouseup dispatches grid:column-resized with column + final width", async () => {
    await tick()

    const listener = vi.fn()
    document.addEventListener("grid:column-resized", listener)

    mouseDown(document.getElementById("handle-name"), 220)
    mouseMove(280)
    mouseUp(280)

    expect(listener).toHaveBeenCalledTimes(1)
    expect(listener.mock.calls[0][0].detail).toEqual({
      column: "name",
      width: 280,
    })

    document.removeEventListener("grid:column-resized", listener)
  })

  it("mouseup removes the body resizing class", async () => {
    await tick()

    mouseDown(document.getElementById("handle-name"), 220)
    expect(document.body.classList.contains("st-grid--resizing")).toBe(true)

    mouseUp(220)
    expect(document.body.classList.contains("st-grid--resizing")).toBe(false)
  })

  it("mouseup removes document listeners (subsequent mousemove is inert)", async () => {
    await tick()

    mouseDown(document.getElementById("handle-name"), 220)
    mouseMove(280)
    mouseUp(280)

    // Another mousemove after mouseup must NOT mutate widths.
    mouseMove(500)
    expect(document.getElementById("col-name").style.width).toBe("280px")
  })

  it("dispatches a CustomEvent that bubbles from the controller's element", async () => {
    await tick()

    const elListener = vi.fn()
    const el = document.getElementById("header")
    el.addEventListener("grid:column-resized", elListener)

    mouseDown(document.getElementById("handle-name"), 220)
    mouseMove(260)
    mouseUp(260)

    expect(elListener).toHaveBeenCalledTimes(1)
    const event = elListener.mock.calls[0][0]
    expect(event).toBeInstanceOf(CustomEvent)
    expect(event.bubbles).toBe(true)

    el.removeEventListener("grid:column-resized", elListener)
  })
})

describe("grid_resize_controller — idempotency", () => {
  it("multiple mousedowns without mouseup don't double-bind", async () => {
    await tick()

    const listener = vi.fn()
    document.addEventListener("grid:column-resized", listener)

    // Two mousedowns in a row (no intervening mouseup) — the second should
    // re-seat state, not stack a second pair of document listeners.
    mouseDown(document.getElementById("handle-name"), 220)
    mouseDown(document.getElementById("handle-name"), 230)

    mouseMove(290) // delta from the SECOND mousedown: 290-230 = 60 → 280
    expect(document.getElementById("col-name").style.width).toBe("280px")

    mouseUp(290)
    // Exactly one resize event: if we'd double-bound, mouseup would fire
    // twice (or the prior drag would still be active).
    expect(listener).toHaveBeenCalledTimes(1)

    // And after the single mouseup, no listeners should remain.
    mouseMove(400)
    expect(document.getElementById("col-name").style.width).toBe("280px")

    document.removeEventListener("grid:column-resized", listener)
  })
})

describe("grid_resize_controller — disconnect cleanup", () => {
  it("disconnect during a drag tears down document listeners cleanly", async () => {
    await tick()

    mouseDown(document.getElementById("handle-name"), 220)
    expect(document.body.classList.contains("st-grid--resizing")).toBe(true)

    // Yank the controller element. Stimulus runs disconnect() on a microtask.
    document.getElementById("header").remove()
    await Promise.resolve()
    await Promise.resolve()

    // Body class cleared, and a stray mousemove/mouseup must not blow up
    // or mutate anything (the columnheader is gone, but body cells remain).
    expect(document.body.classList.contains("st-grid--resizing")).toBe(false)

    const listener = vi.fn()
    document.addEventListener("grid:column-resized", listener)

    mouseMove(400)
    mouseUp(400)

    // No final dispatch from the torn-down controller.
    expect(listener).not.toHaveBeenCalled()
    // Body cells from the orphaned drag should NOT have moved post-disconnect.
    expect(document.getElementById("cell-name-0").style.width).toBe("220px")

    document.removeEventListener("grid:column-resized", listener)
  })

  it("disconnect when not dragging is a no-op", async () => {
    await tick()

    document.getElementById("header").remove()
    await Promise.resolve()
    await Promise.resolve()

    // No errors, no body class.
    expect(document.body.classList.contains("st-grid--resizing")).toBe(false)
  })
})

describe("grid_resize_controller — multi-column independence", () => {
  it("resizing the second column targets only that column", async () => {
    await tick()

    const listener = vi.fn()
    document.addEventListener("grid:column-resized", listener)

    mouseDown(document.getElementById("handle-total"), 120)
    mouseMove(200) // delta +80 → 200px
    mouseUp(200)

    expect(document.getElementById("col-total").style.width).toBe("200px")
    expect(document.getElementById("cell-total-0").style.width).toBe("200px")
    expect(document.getElementById("cell-total-1").style.width).toBe("200px")
    // name column untouched.
    expect(document.getElementById("col-name").style.width).toBe("220px")
    expect(document.getElementById("cell-name-0").style.width).toBe("220px")

    expect(listener).toHaveBeenCalledTimes(1)
    expect(listener.mock.calls[0][0].detail).toEqual({
      column: "total",
      width: 200,
    })

    document.removeEventListener("grid:column-resized", listener)
  })
})
