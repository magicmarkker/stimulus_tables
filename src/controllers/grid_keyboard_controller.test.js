import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { Application } from "@hotwired/stimulus"
import GridKeyboardController from "./grid_keyboard_controller.js"

// Wait a tick so Stimulus can attach controllers after Application.start().
const tick = () => new Promise((r) => setTimeout(r, 0))

// Two flushes is the dependable way to drain Stimulus's MutationObserver
// (microtask-scheduled, sometimes batched) — used when we yank a node and
// need disconnect() to have fired before assertions.
const flushObservers = async () => {
  await Promise.resolve()
  await Promise.resolve()
}

// Build a body row with N cells. We render only body rows in these specs;
// header/filter rows are out of scope per the controller contract and would
// just add noise. Each cell carries a `data-grid-column` so the dispatched
// event detail can be asserted against expected column names.
const buildRow = (rowIndex, columns) => `
  <div role="row" data-grid-row-index="${rowIndex}">
    ${columns
      .map(
        (col) =>
          `<div role="gridcell" data-grid-column="${col}" id="r${rowIndex}-${col}">${col}-${rowIndex}</div>`
      )
      .join("")}
  </div>
`

const fixture = ({ rows = 3, columns = ["id", "name", "total"], values = "" } = {}) => {
  const rowHtml = Array.from({ length: rows }, (_, i) => buildRow(i, columns)).join("")
  return `
    <div id="grid"
         class="st-grid"
         role="grid"
         tabindex="0"
         data-controller="grid-keyboard"
         ${values}>
      <div class="st-grid__rows" role="rowgroup">
        ${rowHtml}
      </div>
    </div>
  `
}

const press = (key, options = {}) => {
  const target = document.activeElement || document.getElementById("grid")
  target.dispatchEvent(
    new KeyboardEvent("keydown", {
      key,
      bubbles: true,
      cancelable: true,
      ...options,
    })
  )
}

let application

beforeEach(() => {
  document.body.innerHTML = fixture()
  application = Application.start()
  application.register("grid-keyboard", GridKeyboardController)
})

afterEach(() => {
  application.stop()
  document.body.innerHTML = ""
  vi.useRealTimers()
})

const cell = (row, col) => document.getElementById(`r${row}-${col}`)

describe("grid_keyboard_controller — connection / roving tabindex setup", () => {
  it("connects without error", async () => {
    await tick()
    const el = document.getElementById("grid")
    expect(application.getControllerForElementAndIdentifier(el, "grid-keyboard")).toBeTruthy()
  })

  it("sets tabindex=0 on the first cell and tabindex=-1 on all others", async () => {
    await tick()
    expect(cell(0, "id").getAttribute("tabindex")).toBe("0")
    expect(cell(0, "name").getAttribute("tabindex")).toBe("-1")
    expect(cell(0, "total").getAttribute("tabindex")).toBe("-1")
    expect(cell(1, "id").getAttribute("tabindex")).toBe("-1")
    expect(cell(2, "total").getAttribute("tabindex")).toBe("-1")
  })

  it("does not error on an empty grid", async () => {
    document.body.innerHTML = `
      <div id="grid"
           class="st-grid"
           role="grid"
           tabindex="0"
           data-controller="grid-keyboard">
        <div class="st-grid__rows" role="rowgroup"></div>
      </div>
    `
    await tick()
    const el = document.getElementById("grid")
    const controller = application.getControllerForElementAndIdentifier(el, "grid-keyboard")
    expect(controller).toBeTruthy()
    // Sanity: pressing a key does nothing and does not throw.
    expect(() => press("ArrowRight")).not.toThrow()
  })
})

describe("grid_keyboard_controller — arrow navigation", () => {
  beforeEach(async () => {
    await tick()
    cell(0, "id").focus()
  })

  it("ArrowRight moves focus to the next cell in the row and updates tabindex", async () => {
    press("ArrowRight")
    expect(document.activeElement).toBe(cell(0, "name"))
    expect(cell(0, "id").getAttribute("tabindex")).toBe("-1")
    expect(cell(0, "name").getAttribute("tabindex")).toBe("0")
  })

  it("ArrowLeft moves focus to the previous cell in the row", async () => {
    cell(0, "name").focus()
    cell(0, "id").setAttribute("tabindex", "-1")
    cell(0, "name").setAttribute("tabindex", "0")

    press("ArrowLeft")
    expect(document.activeElement).toBe(cell(0, "id"))
    expect(cell(0, "id").getAttribute("tabindex")).toBe("0")
    expect(cell(0, "name").getAttribute("tabindex")).toBe("-1")
  })

  it("ArrowDown moves focus to the same column in the next row", async () => {
    press("ArrowRight") // now on r0-name
    press("ArrowDown")
    expect(document.activeElement).toBe(cell(1, "name"))
    expect(cell(1, "name").getAttribute("tabindex")).toBe("0")
  })

  it("ArrowUp moves focus to the same column in the previous row", async () => {
    cell(2, "total").focus()
    cell(0, "id").setAttribute("tabindex", "-1")
    cell(2, "total").setAttribute("tabindex", "0")

    press("ArrowUp")
    expect(document.activeElement).toBe(cell(1, "total"))
    expect(cell(1, "total").getAttribute("tabindex")).toBe("0")
  })

  it("ArrowUp on first row is a no-op", async () => {
    press("ArrowUp")
    expect(document.activeElement).toBe(cell(0, "id"))
    expect(cell(0, "id").getAttribute("tabindex")).toBe("0")
  })

  it("ArrowDown on last row is a no-op", async () => {
    cell(2, "id").focus()
    cell(0, "id").setAttribute("tabindex", "-1")
    cell(2, "id").setAttribute("tabindex", "0")

    press("ArrowDown")
    expect(document.activeElement).toBe(cell(2, "id"))
    expect(cell(2, "id").getAttribute("tabindex")).toBe("0")
  })

  it("ArrowRight at end of row stays put when wrapRows=false", async () => {
    cell(0, "total").focus()
    cell(0, "id").setAttribute("tabindex", "-1")
    cell(0, "total").setAttribute("tabindex", "0")

    press("ArrowRight")
    expect(document.activeElement).toBe(cell(0, "total"))
    expect(cell(0, "total").getAttribute("tabindex")).toBe("0")
  })

  it("ArrowLeft at start of row stays put when wrapRows=false", async () => {
    press("ArrowLeft")
    expect(document.activeElement).toBe(cell(0, "id"))
    expect(cell(0, "id").getAttribute("tabindex")).toBe("0")
  })
})

describe("grid_keyboard_controller — wrapRows=true", () => {
  beforeEach(async () => {
    document.body.innerHTML = fixture({ values: 'data-grid-keyboard-wrap-rows-value="true"' })
    application.register("grid-keyboard", GridKeyboardController)
    await tick()
  })

  it("ArrowRight at end of row wraps to first cell of next row", async () => {
    cell(0, "total").focus()
    cell(0, "id").setAttribute("tabindex", "-1")
    cell(0, "total").setAttribute("tabindex", "0")

    press("ArrowRight")
    expect(document.activeElement).toBe(cell(1, "id"))
    expect(cell(0, "total").getAttribute("tabindex")).toBe("-1")
    expect(cell(1, "id").getAttribute("tabindex")).toBe("0")
  })

  it("ArrowLeft at start of row wraps to last cell of previous row", async () => {
    cell(1, "id").focus()
    cell(0, "id").setAttribute("tabindex", "-1")
    cell(1, "id").setAttribute("tabindex", "0")

    press("ArrowLeft")
    expect(document.activeElement).toBe(cell(0, "total"))
    expect(cell(0, "total").getAttribute("tabindex")).toBe("0")
  })

  it("ArrowRight at end of LAST row stays put even with wrapRows=true", async () => {
    cell(2, "total").focus()
    cell(0, "id").setAttribute("tabindex", "-1")
    cell(2, "total").setAttribute("tabindex", "0")

    press("ArrowRight")
    expect(document.activeElement).toBe(cell(2, "total"))
  })
})

describe("grid_keyboard_controller — Home / End", () => {
  beforeEach(async () => {
    await tick()
  })

  it("Home moves to first cell of the current row", async () => {
    cell(1, "total").focus()
    cell(0, "id").setAttribute("tabindex", "-1")
    cell(1, "total").setAttribute("tabindex", "0")

    press("Home")
    expect(document.activeElement).toBe(cell(1, "id"))
    expect(cell(1, "id").getAttribute("tabindex")).toBe("0")
  })

  it("End moves to last cell of the current row", async () => {
    cell(1, "id").focus()
    cell(0, "id").setAttribute("tabindex", "-1")
    cell(1, "id").setAttribute("tabindex", "0")

    press("End")
    expect(document.activeElement).toBe(cell(1, "total"))
    expect(cell(1, "total").getAttribute("tabindex")).toBe("0")
  })

  it("Ctrl+Home moves to the first cell of the grid", async () => {
    cell(2, "total").focus()
    cell(0, "id").setAttribute("tabindex", "-1")
    cell(2, "total").setAttribute("tabindex", "0")

    press("Home", { ctrlKey: true })
    expect(document.activeElement).toBe(cell(0, "id"))
    expect(cell(0, "id").getAttribute("tabindex")).toBe("0")
  })

  it("Ctrl+End moves to the last cell of the grid", async () => {
    cell(0, "id").focus()
    press("End", { ctrlKey: true })
    expect(document.activeElement).toBe(cell(2, "total"))
    expect(cell(2, "total").getAttribute("tabindex")).toBe("0")
  })
})

describe("grid_keyboard_controller — PageDown / PageUp", () => {
  beforeEach(() => {
    document.body.innerHTML = fixture({
      rows: 50,
      columns: ["id", "name", "total"],
      values: 'data-grid-keyboard-page-size-value="10"',
    })
    application.register("grid-keyboard", GridKeyboardController)
  })

  it("PageDown moves down by pageSize rows", async () => {
    await tick()
    cell(0, "name").focus()
    cell(0, "id").setAttribute("tabindex", "-1")
    cell(0, "name").setAttribute("tabindex", "0")

    press("PageDown")
    expect(document.activeElement).toBe(cell(10, "name"))
    expect(cell(10, "name").getAttribute("tabindex")).toBe("0")
  })

  it("PageUp moves up by pageSize rows", async () => {
    await tick()
    cell(20, "name").focus()
    cell(0, "id").setAttribute("tabindex", "-1")
    cell(20, "name").setAttribute("tabindex", "0")

    press("PageUp")
    expect(document.activeElement).toBe(cell(10, "name"))
    expect(cell(10, "name").getAttribute("tabindex")).toBe("0")
  })

  it("PageDown near the end clamps to the last row", async () => {
    await tick()
    cell(45, "id").focus()
    cell(0, "id").setAttribute("tabindex", "-1")
    cell(45, "id").setAttribute("tabindex", "0")

    press("PageDown")
    expect(document.activeElement).toBe(cell(49, "id"))
    expect(cell(49, "id").getAttribute("tabindex")).toBe("0")
  })

  it("PageUp near the top clamps to the first row", async () => {
    await tick()
    cell(3, "name").focus()
    cell(0, "id").setAttribute("tabindex", "-1")
    cell(3, "name").setAttribute("tabindex", "0")

    press("PageUp")
    expect(document.activeElement).toBe(cell(0, "name"))
    expect(cell(0, "name").getAttribute("tabindex")).toBe("0")
  })
})

describe("grid_keyboard_controller — activation (Enter / Space)", () => {
  beforeEach(async () => {
    await tick()
    cell(0, "id").focus()
  })

  it("Enter dispatches grid:cell-activated with detail { column, rowIndex, cell }", async () => {
    press("ArrowRight") // r0-name
    press("ArrowDown")  // r1-name

    const listener = vi.fn()
    document.addEventListener("grid:cell-activated", listener)

    press("Enter")

    expect(listener).toHaveBeenCalledTimes(1)
    const detail = listener.mock.calls[0][0].detail
    expect(detail.column).toBe("name")
    expect(detail.rowIndex).toBe(1)
    expect(detail.cell).toBe(cell(1, "name"))

    document.removeEventListener("grid:cell-activated", listener)
  })

  it("Space dispatches grid:cell-activated", async () => {
    const listener = vi.fn()
    document.addEventListener("grid:cell-activated", listener)

    press(" ")

    expect(listener).toHaveBeenCalledTimes(1)
    expect(listener.mock.calls[0][0].detail.column).toBe("id")
    expect(listener.mock.calls[0][0].detail.rowIndex).toBe(0)

    document.removeEventListener("grid:cell-activated", listener)
  })

  it("Enter event preventDefault is called (no native scroll)", async () => {
    const event = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })
    document.activeElement.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
  })
})

describe("grid_keyboard_controller — grid:cell-focused event", () => {
  beforeEach(async () => {
    await tick()
    cell(0, "id").focus()
  })

  it("fires grid:cell-focused on every navigation with the right detail", async () => {
    const listener = vi.fn()
    document.addEventListener("grid:cell-focused", listener)

    press("ArrowRight")
    press("ArrowDown")

    expect(listener).toHaveBeenCalledTimes(2)
    expect(listener.mock.calls[0][0].detail.column).toBe("name")
    expect(listener.mock.calls[0][0].detail.rowIndex).toBe(0)
    expect(listener.mock.calls[1][0].detail.column).toBe("name")
    expect(listener.mock.calls[1][0].detail.rowIndex).toBe(1)
    expect(listener.mock.calls[1][0].detail.cell).toBe(cell(1, "name"))

    document.removeEventListener("grid:cell-focused", listener)
  })

  it("dispatches a CustomEvent that bubbles from the grid root", async () => {
    const elListener = vi.fn()
    document.getElementById("grid").addEventListener("grid:cell-focused", elListener)

    press("ArrowRight")

    expect(elListener).toHaveBeenCalledTimes(1)
    expect(elListener.mock.calls[0][0]).toBeInstanceOf(CustomEvent)
    expect(elListener.mock.calls[0][0].bubbles).toBe(true)

    document.getElementById("grid").removeEventListener("grid:cell-focused", elListener)
  })
})

describe("grid_keyboard_controller — preventDefault for navigation keys", () => {
  beforeEach(async () => {
    await tick()
    cell(0, "id").focus()
  })

  it("ArrowRight default is prevented", () => {
    const event = new KeyboardEvent("keydown", {
      key: "ArrowRight",
      bubbles: true,
      cancelable: true,
    })
    cell(0, "id").dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
  })

  it("ArrowDown default is prevented", () => {
    const event = new KeyboardEvent("keydown", {
      key: "ArrowDown",
      bubbles: true,
      cancelable: true,
    })
    cell(0, "id").dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
  })

  it("unrelated keys do NOT have their default prevented", () => {
    const event = new KeyboardEvent("keydown", {
      key: "a",
      bubbles: true,
      cancelable: true,
    })
    cell(0, "id").dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
  })
})

describe("grid_keyboard_controller — recovery when active cell is removed", () => {
  it("falls back to the first cell on next keypress when active cell is evicted from the DOM", async () => {
    await tick()
    // Move to (1, name) so it's clear we're not just lucky-on-first-cell.
    cell(0, "id").focus()
    press("ArrowRight")
    press("ArrowDown")
    expect(document.activeElement).toBe(cell(1, "name"))

    // Simulate virt scroll evicting row 1.
    cell(1, "id").parentElement.remove()
    await flushObservers()

    // Focus is now nowhere (parent removed) — controller should snap to (0, id).
    // Dispatch the keydown directly on the grid root since document.activeElement
    // is now the detached parent / body and would not bubble through the grid.
    document.getElementById("grid").dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true })
    )
    expect(document.activeElement).toBe(cell(0, "id"))
    expect(cell(0, "id").getAttribute("tabindex")).toBe("0")
  })
})

describe("grid_keyboard_controller — disconnect cleanup", () => {
  it("removes the keydown listener so late events do nothing", async () => {
    await tick()
    const el = document.getElementById("grid")
    const focusedListener = vi.fn()
    document.addEventListener("grid:cell-focused", focusedListener)

    cell(0, "id").focus()

    // Yank the element. Stimulus will run disconnect() via MutationObserver.
    el.remove()
    await flushObservers()

    // Synthesize a keydown on the (now-detached) cell. With the listener
    // removed the controller should not respond.
    el.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true })
    )

    expect(focusedListener).not.toHaveBeenCalled()
    document.removeEventListener("grid:cell-focused", focusedListener)
  })
})
