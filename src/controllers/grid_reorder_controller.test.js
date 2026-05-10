import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { Application } from "@hotwired/stimulus"
import GridReorderController from "./grid_reorder_controller.js"

// Wait a tick so Stimulus can attach controllers after Application.start().
const tick = () => new Promise((r) => setTimeout(r, 0))

// jsdom DragEvent quirks: jsdom ships DragEvent + a DataTransfer constructor,
// but the dataTransfer property on the event is not always populated, and
// DataTransfer.setData is sometimes a no-op stub. Constructing a plain Event
// and attaching a vi-mocked dataTransfer ourselves is the most reliable
// pattern across jsdom versions and lets us assert calls into setData/getData.
const dispatchDrag = (el, type, opts = {}) => {
  const event = new Event(type, { bubbles: true, cancelable: true })
  const { dataTransfer: dtOverrides, clientX, relatedTarget, ...rest } = opts

  // Plain object, not a DataTransfer instance — vi.fn for the methods so tests
  // can introspect calls; effectAllowed/dropEffect are plain string fields.
  const dataTransfer = {
    setData: vi.fn(),
    getData: vi.fn(() => ""),
    effectAllowed: "",
    dropEffect: "",
    ...dtOverrides,
  }
  Object.defineProperty(event, "dataTransfer", {
    value: dataTransfer,
    writable: true,
  })
  if (typeof clientX === "number") {
    Object.defineProperty(event, "clientX", { value: clientX })
  }
  if (relatedTarget !== undefined) {
    Object.defineProperty(event, "relatedTarget", { value: relatedTarget })
  }
  for (const [k, v] of Object.entries(rest)) {
    Object.defineProperty(event, k, { value: v })
  }
  el.dispatchEvent(event)
  return event
}

// Helper: stub a stable rect on a cell so left/right-half cursor logic is
// deterministic. jsdom's default getBoundingClientRect returns zeros.
const stubRect = (el, { left, width }) => {
  el.getBoundingClientRect = () => ({
    left,
    right: left + width,
    width,
    top: 0,
    bottom: 40,
    height: 40,
    x: left,
    y: 0,
  })
}

// Fixture mirrors the partial: a header rowgroup (mounts the controller)
// plus a separate rows region with two body rows. Each body row carries a
// cell per column with matching `data-grid-column` so the optimistic body
// swap has something to move.
const fixture = `
  <div id="grid" class="st-grid">
    <div id="header"
         class="st-grid__header"
         data-controller="grid-reorder">
      <div class="st-grid__header-row" role="row">
        <div id="col-id"
             role="columnheader"
             draggable="true"
             data-grid-column="id"
             class="st-grid__cell st-grid__cell--header col-id">
          <span class="st-grid__header-label">ID</span>
        </div>
        <div id="col-name"
             role="columnheader"
             draggable="true"
             data-grid-column="name"
             class="st-grid__cell st-grid__cell--header col-name">
          <span class="st-grid__header-label">Name</span>
        </div>
        <div id="col-total"
             role="columnheader"
             draggable="true"
             data-grid-column="total"
             class="st-grid__cell st-grid__cell--header col-total">
          <span class="st-grid__header-label">Total</span>
        </div>
      </div>
    </div>

    <div class="st-grid__rows">
      <div id="row-1" class="st-grid__row" role="row" data-grid-row-id="1">
        <div class="st-grid__cell" data-grid-column="id">1</div>
        <div class="st-grid__cell" data-grid-column="name">Acme</div>
        <div class="st-grid__cell" data-grid-column="total">$10</div>
      </div>
      <div id="row-2" class="st-grid__row" role="row" data-grid-row-id="2">
        <div class="st-grid__cell" data-grid-column="id">2</div>
        <div class="st-grid__cell" data-grid-column="name">Beta</div>
        <div class="st-grid__cell" data-grid-column="total">$20</div>
      </div>
    </div>
  </div>
`

let application

beforeEach(() => {
  document.body.innerHTML = fixture
  application = Application.start()
  application.register("grid-reorder", GridReorderController)
})

afterEach(() => {
  application.stop()
  document.body.innerHTML = ""
  vi.useRealTimers()
})

const getController = () => {
  const el = document.getElementById("header")
  return application.getControllerForElementAndIdentifier(el, "grid-reorder")
}

const columnOrder = (rowEl) =>
  Array.from(rowEl.querySelectorAll("[data-grid-column]")).map((c) =>
    c.getAttribute("data-grid-column")
  )

describe("grid_reorder_controller — connection", () => {
  it("connects without error", async () => {
    await tick()
    expect(getController()).toBeTruthy()
  })
})

describe("grid_reorder_controller — dragstart", () => {
  it("sets dataTransfer text/plain to the source column", async () => {
    await tick()
    const source = document.getElementById("col-name")
    const ev = dispatchDrag(source, "dragstart")
    expect(ev.dataTransfer.setData).toHaveBeenCalledWith("text/plain", "name")
  })

  it("sets effectAllowed to 'move'", async () => {
    await tick()
    const source = document.getElementById("col-name")
    const ev = dispatchDrag(source, "dragstart")
    expect(ev.dataTransfer.effectAllowed).toBe("move")
  })

  it("adds .st-grid__cell--dragging to the source cell", async () => {
    await tick()
    const source = document.getElementById("col-name")
    dispatchDrag(source, "dragstart")
    expect(source.classList.contains("st-grid__cell--dragging")).toBe(true)
  })

  it("does not crash when dragstart fires on an inner element (delegation)", async () => {
    await tick()
    const inner = document.querySelector("#col-name .st-grid__header-label")
    dispatchDrag(inner, "dragstart")
    const source = document.getElementById("col-name")
    expect(source.classList.contains("st-grid__cell--dragging")).toBe(true)
  })
})

describe("grid_reorder_controller — dragover", () => {
  it("preventDefaults so drop is allowed", async () => {
    await tick()
    dispatchDrag(document.getElementById("col-name"), "dragstart")
    const target = document.getElementById("col-total")
    const ev = dispatchDrag(target, "dragover")
    expect(ev.defaultPrevented).toBe(true)
  })

  it("sets dropEffect to 'move'", async () => {
    await tick()
    dispatchDrag(document.getElementById("col-name"), "dragstart")
    const target = document.getElementById("col-total")
    const ev = dispatchDrag(target, "dragover")
    expect(ev.dataTransfer.dropEffect).toBe("move")
  })

  it("adds .st-grid__cell--drop-target to the hovered cell", async () => {
    await tick()
    dispatchDrag(document.getElementById("col-name"), "dragstart")
    const target = document.getElementById("col-total")
    dispatchDrag(target, "dragover")
    expect(target.classList.contains("st-grid__cell--drop-target")).toBe(true)
  })

  it("removes the drop-target class from any other cell when hovering a new one", async () => {
    await tick()
    dispatchDrag(document.getElementById("col-name"), "dragstart")
    const first = document.getElementById("col-id")
    const second = document.getElementById("col-total")
    dispatchDrag(first, "dragover")
    expect(first.classList.contains("st-grid__cell--drop-target")).toBe(true)

    dispatchDrag(second, "dragover")
    expect(first.classList.contains("st-grid__cell--drop-target")).toBe(false)
    expect(second.classList.contains("st-grid__cell--drop-target")).toBe(true)
  })

  it("does not paint the drop-target class on the source cell itself", async () => {
    await tick()
    const source = document.getElementById("col-name")
    dispatchDrag(source, "dragstart")
    dispatchDrag(source, "dragover")
    expect(source.classList.contains("st-grid__cell--drop-target")).toBe(false)
  })
})

describe("grid_reorder_controller — dragleave", () => {
  it("removes .st-grid__cell--drop-target when leaving entirely", async () => {
    await tick()
    dispatchDrag(document.getElementById("col-name"), "dragstart")
    const target = document.getElementById("col-total")
    dispatchDrag(target, "dragover")
    expect(target.classList.contains("st-grid__cell--drop-target")).toBe(true)

    // relatedTarget outside the cell → real leave.
    dispatchDrag(target, "dragleave", { relatedTarget: document.body })
    expect(target.classList.contains("st-grid__cell--drop-target")).toBe(false)
  })

  it("keeps the class when moving onto a child of the cell (not a real leave)", async () => {
    await tick()
    dispatchDrag(document.getElementById("col-name"), "dragstart")
    const target = document.getElementById("col-total")
    const child = target.querySelector(".st-grid__header-label")
    dispatchDrag(target, "dragover")

    dispatchDrag(target, "dragleave", { relatedTarget: child })
    expect(target.classList.contains("st-grid__cell--drop-target")).toBe(true)
  })
})

describe("grid_reorder_controller — drop dispatches event", () => {
  it("dispatches grid:column-reordered with column/before/position", async () => {
    await tick()
    const listener = vi.fn()
    document.addEventListener("grid:column-reordered", listener)

    const source = document.getElementById("col-name")
    const target = document.getElementById("col-total")
    stubRect(target, { left: 200, width: 100 })

    dispatchDrag(source, "dragstart")
    // clientX = 220 → left half of target (200..300) → "before"
    dispatchDrag(target, "drop", { clientX: 220 })

    expect(listener).toHaveBeenCalledTimes(1)
    expect(listener.mock.calls[0][0].detail).toEqual({
      column: "name",
      before: "total",
      position: "before",
    })

    document.removeEventListener("grid:column-reordered", listener)
  })

  it("encodes position 'after' when cursor is on the right half of the target", async () => {
    await tick()
    const listener = vi.fn()
    document.addEventListener("grid:column-reordered", listener)

    const source = document.getElementById("col-name")
    const target = document.getElementById("col-total")
    stubRect(target, { left: 200, width: 100 })

    dispatchDrag(source, "dragstart")
    // clientX = 280 → right half → "after"
    dispatchDrag(target, "drop", { clientX: 280 })

    expect(listener.mock.calls[0][0].detail.position).toBe("after")

    document.removeEventListener("grid:column-reordered", listener)
  })

  it("dispatches a CustomEvent that bubbles from the controller's element", async () => {
    await tick()
    const elListener = vi.fn()
    const el = document.getElementById("header")
    el.addEventListener("grid:column-reordered", elListener)

    dispatchDrag(document.getElementById("col-name"), "dragstart")
    dispatchDrag(document.getElementById("col-total"), "drop", { clientX: 0 })

    expect(elListener).toHaveBeenCalledTimes(1)
    const event = elListener.mock.calls[0][0]
    expect(event).toBeInstanceOf(CustomEvent)
    expect(event.bubbles).toBe(true)

    el.removeEventListener("grid:column-reordered", elListener)
  })

  it("does NOT dispatch when dropping onto the source cell itself", async () => {
    await tick()
    const listener = vi.fn()
    document.addEventListener("grid:column-reordered", listener)

    const source = document.getElementById("col-name")
    dispatchDrag(source, "dragstart")
    dispatchDrag(source, "drop")

    expect(listener).not.toHaveBeenCalled()

    document.removeEventListener("grid:column-reordered", listener)
  })

  it("preventDefaults the drop event", async () => {
    await tick()
    dispatchDrag(document.getElementById("col-name"), "dragstart")
    const ev = dispatchDrag(document.getElementById("col-total"), "drop", {
      clientX: 0,
    })
    expect(ev.defaultPrevented).toBe(true)
  })
})

describe("grid_reorder_controller — optimistic DOM swap", () => {
  it("moves the source header before the target (position=before)", async () => {
    await tick()
    const source = document.getElementById("col-name")
    const target = document.getElementById("col-id")
    stubRect(target, { left: 0, width: 100 })

    dispatchDrag(source, "dragstart")
    // clientX = 10 → left half → "before"
    dispatchDrag(target, "drop", { clientX: 10 })

    const headerRow = document.querySelector("#header [role='row']")
    expect(columnOrder(headerRow)).toEqual(["name", "id", "total"])
  })

  it("moves the source header after the target (position=after)", async () => {
    await tick()
    const source = document.getElementById("col-id")
    const target = document.getElementById("col-name")
    stubRect(target, { left: 100, width: 100 })

    dispatchDrag(source, "dragstart")
    // clientX = 180 → right half → "after"
    dispatchDrag(target, "drop", { clientX: 180 })

    const headerRow = document.querySelector("#header [role='row']")
    expect(columnOrder(headerRow)).toEqual(["name", "id", "total"])
  })

  it("moves the corresponding cell in every body row (default swapBodies=true)", async () => {
    await tick()
    const source = document.getElementById("col-name")
    const target = document.getElementById("col-id")
    stubRect(target, { left: 0, width: 100 })

    dispatchDrag(source, "dragstart")
    dispatchDrag(target, "drop", { clientX: 10 })

    expect(columnOrder(document.getElementById("row-1"))).toEqual([
      "name",
      "id",
      "total",
    ])
    expect(columnOrder(document.getElementById("row-2"))).toEqual([
      "name",
      "id",
      "total",
    ])
  })

  it("does not touch body rows when swapBodies is false", async () => {
    await tick()
    const el = document.getElementById("header")
    el.setAttribute("data-grid-reorder-swap-bodies-value", "false")
    // Re-assert connection after value change. Stimulus reflects values
    // synchronously, but we wait a tick to be safe.
    await tick()

    const source = document.getElementById("col-name")
    const target = document.getElementById("col-id")
    stubRect(target, { left: 0, width: 100 })

    dispatchDrag(source, "dragstart")
    dispatchDrag(target, "drop", { clientX: 10 })

    // Header reorders…
    const headerRow = document.querySelector("#header [role='row']")
    expect(columnOrder(headerRow)).toEqual(["name", "id", "total"])

    // …but body rows are untouched.
    expect(columnOrder(document.getElementById("row-1"))).toEqual([
      "id",
      "name",
      "total",
    ])
    expect(columnOrder(document.getElementById("row-2"))).toEqual([
      "id",
      "name",
      "total",
    ])
  })

  it("leaves the DOM unchanged on a self-drop", async () => {
    await tick()
    const source = document.getElementById("col-name")
    dispatchDrag(source, "dragstart")
    dispatchDrag(source, "drop")

    const headerRow = document.querySelector("#header [role='row']")
    expect(columnOrder(headerRow)).toEqual(["id", "name", "total"])
    expect(columnOrder(document.getElementById("row-1"))).toEqual([
      "id",
      "name",
      "total",
    ])
  })
})

describe("grid_reorder_controller — dragend cleanup", () => {
  it("removes .st-grid__cell--dragging from the source after dragend", async () => {
    await tick()
    const source = document.getElementById("col-name")
    dispatchDrag(source, "dragstart")
    expect(source.classList.contains("st-grid__cell--dragging")).toBe(true)

    dispatchDrag(source, "dragend")
    expect(source.classList.contains("st-grid__cell--dragging")).toBe(false)
  })

  it("clears any lingering .st-grid__cell--drop-target classes after dragend", async () => {
    await tick()
    const source = document.getElementById("col-name")
    const target = document.getElementById("col-total")
    dispatchDrag(source, "dragstart")
    dispatchDrag(target, "dragover")
    expect(target.classList.contains("st-grid__cell--drop-target")).toBe(true)

    // dragend fires on the source (cancelled drag, dropped outside, etc.)
    dispatchDrag(source, "dragend")
    expect(target.classList.contains("st-grid__cell--drop-target")).toBe(false)
  })

  it("cleans up classes after a successful drop too", async () => {
    await tick()
    const source = document.getElementById("col-name")
    const target = document.getElementById("col-total")
    stubRect(target, { left: 200, width: 100 })

    dispatchDrag(source, "dragstart")
    dispatchDrag(target, "dragover")
    dispatchDrag(target, "drop", { clientX: 220 })
    dispatchDrag(source, "dragend")

    expect(source.classList.contains("st-grid__cell--dragging")).toBe(false)
    expect(target.classList.contains("st-grid__cell--drop-target")).toBe(false)
  })
})

describe("grid_reorder_controller — disconnect cleanup", () => {
  it("removes listeners so late drag events do nothing", async () => {
    await tick()
    const listener = vi.fn()
    document.addEventListener("grid:column-reordered", listener)

    const el = document.getElementById("header")
    const source = document.getElementById("col-name")
    const target = document.getElementById("col-total")

    el.remove()
    // Stimulus disconnect runs via MutationObserver (microtask).
    await Promise.resolve()
    await Promise.resolve()

    // Re-attach the detached node to a new container so dispatch still works,
    // but on a node that's no longer wired to the controller.
    const sandbox = document.createElement("div")
    document.body.appendChild(sandbox)
    sandbox.appendChild(el)

    dispatchDrag(source, "dragstart")
    dispatchDrag(target, "drop", { clientX: 0 })

    expect(listener).not.toHaveBeenCalled()
    expect(source.classList.contains("st-grid__cell--dragging")).toBe(false)

    document.removeEventListener("grid:column-reordered", listener)
  })
})
