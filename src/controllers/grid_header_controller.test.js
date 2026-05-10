import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { Application } from "@hotwired/stimulus"
import GridHeaderController from "./grid_header_controller.js"

// Wait a tick so Stimulus can attach controllers after Application.start().
const tick = () => new Promise((r) => setTimeout(r, 0))

// Fixture mirrors the partial: a header rowgroup with three columnheader
// cells. `name` starts unsorted, `total` ascending, `created_at` descending.
// `actions` has no `aria-sort` attribute — non-sortable.
const fixture = `
  <div id="header"
       class="st-grid__header"
       role="rowgroup"
       data-controller="grid-header">
    <div class="st-grid__header-row" role="row">
      <div id="col-name"
           role="columnheader"
           data-grid-column="name"
           aria-sort="none"
           class="st-grid__cell st-grid__cell--header col-name">
        <span class="st-grid__header-label">Name</span>
        <span class="st-grid__sort-indicator" aria-hidden="true">▲</span>
      </div>
      <div id="col-total"
           role="columnheader"
           data-grid-column="total"
           aria-sort="ascending"
           class="st-grid__cell st-grid__cell--header col-total">
        <span class="st-grid__header-label">Total</span>
        <span class="st-grid__sort-indicator" aria-hidden="true">▲</span>
      </div>
      <div id="col-created"
           role="columnheader"
           data-grid-column="created_at"
           aria-sort="descending"
           class="st-grid__cell st-grid__cell--header col-created_at">
        <span class="st-grid__header-label">Created</span>
        <span class="st-grid__sort-indicator" aria-hidden="true">▼</span>
      </div>
      <div id="col-actions"
           role="columnheader"
           data-grid-column="actions"
           class="st-grid__cell st-grid__cell--header col-actions">
        <span class="st-grid__header-label">Actions</span>
      </div>
    </div>
  </div>
`

let application

beforeEach(() => {
  document.body.innerHTML = fixture
  application = Application.start()
  application.register("grid-header", GridHeaderController)
})

afterEach(() => {
  application.stop()
  document.body.innerHTML = ""
  vi.useRealTimers()
})

const getController = () => {
  const el = document.getElementById("header")
  return application.getControllerForElementAndIdentifier(el, "grid-header")
}

const click = (el) => {
  el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))
}

describe("grid_header_controller — connection", () => {
  it("connects without error", async () => {
    await tick()
    expect(getController()).toBeTruthy()
  })
})

describe("grid_header_controller — toggleSort cycling", () => {
  it("emits direction 'asc' when current aria-sort is 'none'", async () => {
    await tick()
    const listener = vi.fn()
    document.addEventListener("grid:sort-changed", listener)

    click(document.getElementById("col-name"))

    expect(listener).toHaveBeenCalledTimes(1)
    expect(listener.mock.calls[0][0].detail).toEqual({
      column: "name",
      direction: "asc",
    })

    document.removeEventListener("grid:sort-changed", listener)
  })

  it("emits direction 'desc' when current aria-sort is 'ascending'", async () => {
    await tick()
    const listener = vi.fn()
    document.addEventListener("grid:sort-changed", listener)

    click(document.getElementById("col-total"))

    expect(listener).toHaveBeenCalledTimes(1)
    expect(listener.mock.calls[0][0].detail).toEqual({
      column: "total",
      direction: "desc",
    })

    document.removeEventListener("grid:sort-changed", listener)
  })

  it("emits direction null when current aria-sort is 'descending'", async () => {
    await tick()
    const listener = vi.fn()
    document.addEventListener("grid:sort-changed", listener)

    click(document.getElementById("col-created"))

    expect(listener).toHaveBeenCalledTimes(1)
    expect(listener.mock.calls[0][0].detail).toEqual({
      column: "created_at",
      direction: null,
    })

    document.removeEventListener("grid:sort-changed", listener)
  })
})

describe("grid_header_controller — non-sortable columns", () => {
  it("does NOT emit when clicking a column lacking aria-sort", async () => {
    await tick()
    const listener = vi.fn()
    document.addEventListener("grid:sort-changed", listener)

    click(document.getElementById("col-actions"))

    expect(listener).not.toHaveBeenCalled()

    document.removeEventListener("grid:sort-changed", listener)
  })
})

describe("grid_header_controller — event delegation", () => {
  it("resolves clicks on inner elements to the parent columnheader", async () => {
    await tick()
    const listener = vi.fn()
    document.addEventListener("grid:sort-changed", listener)

    const label = document.querySelector("#col-name .st-grid__header-label")
    click(label)

    expect(listener).toHaveBeenCalledTimes(1)
    expect(listener.mock.calls[0][0].detail).toEqual({
      column: "name",
      direction: "asc",
    })

    document.removeEventListener("grid:sort-changed", listener)
  })

  it("resolves clicks on a deeply-nested element to the parent columnheader", async () => {
    await tick()
    const listener = vi.fn()
    document.addEventListener("grid:sort-changed", listener)

    const indicator = document.querySelector("#col-total .st-grid__sort-indicator")
    click(indicator)

    expect(listener).toHaveBeenCalledTimes(1)
    expect(listener.mock.calls[0][0].detail.column).toBe("total")
    expect(listener.mock.calls[0][0].detail.direction).toBe("desc")

    document.removeEventListener("grid:sort-changed", listener)
  })
})

describe("grid_header_controller — dispatched event shape", () => {
  it("dispatches a CustomEvent that bubbles", async () => {
    await tick()
    const docListener = vi.fn()
    document.addEventListener("grid:sort-changed", docListener)

    click(document.getElementById("col-name"))

    expect(docListener).toHaveBeenCalledTimes(1)
    const event = docListener.mock.calls[0][0]
    expect(event).toBeInstanceOf(CustomEvent)
    expect(event.bubbles).toBe(true)

    document.removeEventListener("grid:sort-changed", docListener)
  })

  it("dispatches from the controller's element", async () => {
    await tick()
    const elListener = vi.fn()
    const el = document.getElementById("header")
    el.addEventListener("grid:sort-changed", elListener)

    click(document.getElementById("col-name"))

    expect(elListener).toHaveBeenCalledTimes(1)

    el.removeEventListener("grid:sort-changed", elListener)
  })

  it("detail.column matches the clicked cell's data-grid-column", async () => {
    await tick()
    const listener = vi.fn()
    document.addEventListener("grid:sort-changed", listener)

    click(document.getElementById("col-name"))
    click(document.getElementById("col-total"))
    click(document.getElementById("col-created"))

    expect(listener).toHaveBeenCalledTimes(3)
    expect(listener.mock.calls[0][0].detail.column).toBe("name")
    expect(listener.mock.calls[1][0].detail.column).toBe("total")
    expect(listener.mock.calls[2][0].detail.column).toBe("created_at")

    document.removeEventListener("grid:sort-changed", listener)
  })
})

describe("grid_header_controller — disconnect cleanup", () => {
  it("removes the listener so no late events fire after unmount", async () => {
    await tick()
    const listener = vi.fn()
    document.addEventListener("grid:sort-changed", listener)

    const el = document.getElementById("header")
    // Capture a reference to a sortable cell BEFORE unmounting so we can
    // dispatch a click against a node that's no longer wired up.
    const cell = document.getElementById("col-name")

    // Yank the element — Stimulus will call disconnect().
    el.remove()
    // Stimulus disconnect runs via MutationObserver (microtask).
    await Promise.resolve()
    await Promise.resolve()

    click(cell)

    expect(listener).not.toHaveBeenCalled()

    document.removeEventListener("grid:sort-changed", listener)
  })
})
