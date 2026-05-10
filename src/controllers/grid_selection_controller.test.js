import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { Application } from "@hotwired/stimulus"
import GridSelectionController from "./grid_selection_controller.js"

// Wait a tick so Stimulus can attach controllers after Application.start().
const tick = () => new Promise((r) => setTimeout(r, 0))

// Wait long enough for the MutationObserver to deliver records (it's
// microtask-scheduled, but jsdom batches; two microtask flushes is reliable).
const flushObservers = async () => {
  await Promise.resolve()
  await Promise.resolve()
}

const buildRow = (id) => `
  <div class="st-grid__row" data-grid-row-id="${id}">
    <div class="st-grid__cell col-select">
      <input type="checkbox"
             class="st-checkbox"
             data-action="change->grid-selection#toggleRow">
    </div>
    <div class="st-grid__cell col-name">Row ${id}</div>
  </div>
`

const fixture = (extra = {}) => `
  <div id="grid"
       class="st-grid"
       data-controller="grid-selection"
       ${extra.filters ? `data-grid-filters-value='${extra.filters}'` : ""}>

    <div class="st-grid__header">
      <div class="st-grid__header-row">
        <div class="st-grid__cell--header col-select">
          <input id="header-cb"
                 type="checkbox"
                 class="st-checkbox"
                 data-action="change->grid-selection#toggleAll">
        </div>
      </div>
    </div>

    <div class="st-grid__rows" id="rows">
      ${buildRow("1")}
      ${buildRow("2")}
      ${buildRow("3")}
    </div>

    <div class="st-grid__bulk-bar"
         id="bulk-bar"
         data-grid-selection-target="bulkBar"
         hidden>
      <span id="count" data-grid-selection-target="count">0 selected</span>
      <a id="select-all-link"
         data-grid-selection-target="selectAllLink"
         data-action="click->grid-selection#selectAllMatching">
        Select all matching
      </a>
      <button id="export-btn"
              data-action="click->grid-selection#runBulkAction"
              data-grid-selection-action-param="export">Export CSV</button>
      <button id="delete-btn"
              data-action="click->grid-selection#runBulkAction"
              data-grid-selection-action-param="delete">Delete</button>
      <button id="clear-btn"
              data-action="click->grid-selection#clear">Clear</button>
    </div>
  </div>
`

let application

beforeEach(() => {
  document.body.innerHTML = fixture()
  application = Application.start()
  application.register("grid-selection", GridSelectionController)
})

afterEach(() => {
  application.stop()
  document.body.innerHTML = ""
  vi.useRealTimers()
})

const getController = () => {
  const el = document.getElementById("grid")
  return application.getControllerForElementAndIdentifier(el, "grid-selection")
}

const change = (el) => {
  el.dispatchEvent(new Event("change", { bubbles: true }))
}

const click = (el) => {
  el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))
}

const rowCheckbox = (id) =>
  document.querySelector(`[data-grid-row-id="${id}"] input[type="checkbox"]`)

describe("grid_selection_controller — connection", () => {
  it("connects without error", async () => {
    await tick()
    expect(getController()).toBeTruthy()
  })

  it("starts with bulk bar hidden, no events fired, empty selection", async () => {
    const listener = vi.fn()
    document.addEventListener("grid:selection-changed", listener)

    document.body.innerHTML = ""
    document.body.innerHTML = fixture()
    await tick()

    expect(document.getElementById("bulk-bar").hidden).toBe(true)
    expect(listener).not.toHaveBeenCalled()

    const ctrl = getController()
    expect(ctrl._selectedIds.size).toBe(0)
    expect(ctrl.modeValue).toBe("explicit")
    expect(ctrl._filterSnapshot).toBeNull()

    document.removeEventListener("grid:selection-changed", listener)
  })
})

describe("grid_selection_controller — toggleRow", () => {
  it("checks a row and adds its id to the selection set", async () => {
    await tick()
    const ctrl = getController()

    const cb = rowCheckbox("1")
    cb.checked = true
    change(cb)

    expect(ctrl._selectedIds.has("1")).toBe(true)
    expect(ctrl._selectedIds.size).toBe(1)
  })

  it("unchecks a previously-checked row and removes it from the set", async () => {
    await tick()
    const ctrl = getController()

    const cb = rowCheckbox("2")
    cb.checked = true
    change(cb)
    expect(ctrl._selectedIds.has("2")).toBe(true)

    cb.checked = false
    change(cb)
    expect(ctrl._selectedIds.has("2")).toBe(false)
    expect(ctrl._selectedIds.size).toBe(0)
  })

  it("adds the selected class to the row when checked", async () => {
    await tick()
    const cb = rowCheckbox("1")
    cb.checked = true
    change(cb)

    const row = document.querySelector('[data-grid-row-id="1"]')
    expect(row.classList.contains("st-grid__row--selected")).toBe(true)
  })

  it("demotes mode from matching-filter back to explicit on toggle", async () => {
    await tick()
    const ctrl = getController()

    ctrl.selectAllMatching()
    expect(ctrl.modeValue).toBe("matching-filter")

    const cb = rowCheckbox("1")
    cb.checked = true
    change(cb)

    expect(ctrl.modeValue).toBe("explicit")
    expect(ctrl._filterSnapshot).toBeNull()
  })
})

describe("grid_selection_controller — toggleAll", () => {
  it("selects all currently-rendered rows when checked", async () => {
    await tick()
    const ctrl = getController()

    const headerCb = document.getElementById("header-cb")
    headerCb.checked = true
    change(headerCb)

    expect(ctrl._selectedIds.size).toBe(3)
    expect(ctrl._selectedIds.has("1")).toBe(true)
    expect(ctrl._selectedIds.has("2")).toBe(true)
    expect(ctrl._selectedIds.has("3")).toBe(true)
  })

  it("syncs each visible row's checkbox + selected class on select-all", async () => {
    await tick()
    const headerCb = document.getElementById("header-cb")
    headerCb.checked = true
    change(headerCb)

    for (const id of ["1", "2", "3"]) {
      expect(rowCheckbox(id).checked).toBe(true)
      const row = document.querySelector(`[data-grid-row-id="${id}"]`)
      expect(row.classList.contains("st-grid__row--selected")).toBe(true)
    }
  })

  it("clears the selection when unchecked", async () => {
    await tick()
    const ctrl = getController()

    const headerCb = document.getElementById("header-cb")
    headerCb.checked = true
    change(headerCb)
    expect(ctrl._selectedIds.size).toBe(3)

    headerCb.checked = false
    change(headerCb)
    expect(ctrl._selectedIds.size).toBe(0)
  })
})

describe("grid_selection_controller — bulk bar visibility", () => {
  it("shows the bulk bar when selection becomes non-empty", async () => {
    await tick()
    expect(document.getElementById("bulk-bar").hidden).toBe(true)

    const cb = rowCheckbox("1")
    cb.checked = true
    change(cb)

    expect(document.getElementById("bulk-bar").hidden).toBe(false)
  })

  it("hides the bulk bar when selection drains to zero", async () => {
    await tick()
    const cb = rowCheckbox("1")
    cb.checked = true
    change(cb)
    expect(document.getElementById("bulk-bar").hidden).toBe(false)

    cb.checked = false
    change(cb)
    expect(document.getElementById("bulk-bar").hidden).toBe(true)
  })
})

describe("grid_selection_controller — count text", () => {
  it("shows 'N selected' in explicit mode", async () => {
    await tick()
    const cb1 = rowCheckbox("1")
    cb1.checked = true
    change(cb1)

    expect(document.getElementById("count").textContent).toBe("1 selected")

    const cb2 = rowCheckbox("2")
    cb2.checked = true
    change(cb2)

    expect(document.getElementById("count").textContent).toBe("2 selected")
  })

  it("shows 'All N matching' after selectAllMatching", async () => {
    await tick()
    // Pre-populate two ids, then promote.
    const cb1 = rowCheckbox("1")
    cb1.checked = true
    change(cb1)
    const cb2 = rowCheckbox("2")
    cb2.checked = true
    change(cb2)

    const ctrl = getController()
    ctrl.selectAllMatching()

    expect(document.getElementById("count").textContent).toBe("All 2 matching")
  })
})

describe("grid_selection_controller — selectAllMatching", () => {
  it("switches mode to matching-filter and captures the filter snapshot", async () => {
    document.body.innerHTML = fixture({ filters: '{"status":"open"}' })
    await tick()
    const ctrl = getController()

    ctrl.selectAllMatching()

    expect(ctrl.modeValue).toBe("matching-filter")
    expect(ctrl._filterSnapshot).toEqual({ status: "open" })
  })

  it("captures null snapshot when no filters are advertised", async () => {
    await tick()
    const ctrl = getController()

    ctrl.selectAllMatching()

    expect(ctrl.modeValue).toBe("matching-filter")
    expect(ctrl._filterSnapshot).toBeNull()
  })

  it("hides the select-all-link in matching-filter mode", async () => {
    await tick()
    const cb = rowCheckbox("1")
    cb.checked = true
    change(cb)
    expect(document.getElementById("select-all-link").hidden).toBe(false)

    const ctrl = getController()
    ctrl.selectAllMatching()

    expect(document.getElementById("select-all-link").hidden).toBe(true)
  })

  it("hides the select-all-link when selection is empty", async () => {
    await tick()
    expect(document.getElementById("select-all-link").hidden).toBe(true)
  })
})

describe("grid_selection_controller — clear()", () => {
  it("empties the selection set", async () => {
    await tick()
    const ctrl = getController()

    const cb1 = rowCheckbox("1")
    cb1.checked = true
    change(cb1)
    const cb2 = rowCheckbox("2")
    cb2.checked = true
    change(cb2)
    expect(ctrl._selectedIds.size).toBe(2)

    click(document.getElementById("clear-btn"))

    expect(ctrl._selectedIds.size).toBe(0)
    expect(document.getElementById("bulk-bar").hidden).toBe(true)
  })

  it("resets matching-filter mode back to explicit and drops the snapshot", async () => {
    document.body.innerHTML = fixture({ filters: '{"status":"open"}' })
    await tick()
    const ctrl = getController()

    ctrl.selectAllMatching()
    expect(ctrl.modeValue).toBe("matching-filter")

    ctrl.clear()

    expect(ctrl.modeValue).toBe("explicit")
    expect(ctrl._filterSnapshot).toBeNull()
  })
})

describe("grid_selection_controller — runBulkAction", () => {
  it("dispatches grid:bulk-action-requested with action + ids in explicit mode", async () => {
    await tick()
    const listener = vi.fn()
    document.addEventListener("grid:bulk-action-requested", listener)

    const cb1 = rowCheckbox("1")
    cb1.checked = true
    change(cb1)
    const cb3 = rowCheckbox("3")
    cb3.checked = true
    change(cb3)

    click(document.getElementById("export-btn"))

    expect(listener).toHaveBeenCalledTimes(1)
    const detail = listener.mock.calls[0][0].detail
    expect(detail.action).toBe("export")
    expect(detail.mode).toBe("explicit")
    expect(detail.ids.sort()).toEqual(["1", "3"])
    expect(detail.filterSnapshot).toBeNull()

    document.removeEventListener("grid:bulk-action-requested", listener)
  })

  it("includes filterSnapshot when in matching-filter mode", async () => {
    document.body.innerHTML = fixture({ filters: '{"status":"open"}' })
    await tick()

    const listener = vi.fn()
    document.addEventListener("grid:bulk-action-requested", listener)

    const ctrl = getController()
    ctrl.selectAllMatching()

    click(document.getElementById("delete-btn"))

    expect(listener).toHaveBeenCalledTimes(1)
    const detail = listener.mock.calls[0][0].detail
    expect(detail.action).toBe("delete")
    expect(detail.mode).toBe("matching-filter")
    expect(detail.filterSnapshot).toEqual({ status: "open" })

    document.removeEventListener("grid:bulk-action-requested", listener)
  })

  it("does not mutate selection state", async () => {
    await tick()
    const ctrl = getController()

    const cb = rowCheckbox("1")
    cb.checked = true
    change(cb)
    const before = Array.from(ctrl._selectedIds)

    click(document.getElementById("export-btn"))

    expect(Array.from(ctrl._selectedIds)).toEqual(before)
    expect(ctrl.modeValue).toBe("explicit")
  })
})

describe("grid_selection_controller — grid:selection-changed", () => {
  it("fires on toggleRow add", async () => {
    await tick()
    const listener = vi.fn()
    document.addEventListener("grid:selection-changed", listener)

    const cb = rowCheckbox("1")
    cb.checked = true
    change(cb)

    expect(listener).toHaveBeenCalledTimes(1)
    const detail = listener.mock.calls[0][0].detail
    expect(detail.ids).toEqual(["1"])
    expect(detail.count).toBe(1)
    expect(detail.mode).toBe("explicit")

    document.removeEventListener("grid:selection-changed", listener)
  })

  it("fires on toggleRow remove", async () => {
    await tick()
    const listener = vi.fn()

    const cb = rowCheckbox("1")
    cb.checked = true
    change(cb)

    document.addEventListener("grid:selection-changed", listener)
    cb.checked = false
    change(cb)

    expect(listener).toHaveBeenCalledTimes(1)
    expect(listener.mock.calls[0][0].detail.count).toBe(0)

    document.removeEventListener("grid:selection-changed", listener)
  })

  it("fires on toggleAll, selectAllMatching, and clear", async () => {
    await tick()
    const listener = vi.fn()
    document.addEventListener("grid:selection-changed", listener)

    const headerCb = document.getElementById("header-cb")
    headerCb.checked = true
    change(headerCb)
    expect(listener).toHaveBeenCalledTimes(1)

    const ctrl = getController()
    ctrl.selectAllMatching()
    expect(listener).toHaveBeenCalledTimes(2)
    expect(listener.mock.calls[1][0].detail.mode).toBe("matching-filter")

    ctrl.clear()
    expect(listener).toHaveBeenCalledTimes(3)
    expect(listener.mock.calls[2][0].detail.count).toBe(0)
    expect(listener.mock.calls[2][0].detail.mode).toBe("explicit")

    document.removeEventListener("grid:selection-changed", listener)
  })

  it("dispatches a CustomEvent that bubbles", async () => {
    await tick()
    const docListener = vi.fn()
    document.addEventListener("grid:selection-changed", docListener)

    const cb = rowCheckbox("1")
    cb.checked = true
    change(cb)

    const event = docListener.mock.calls[0][0]
    expect(event).toBeInstanceOf(CustomEvent)
    expect(event.bubbles).toBe(true)

    document.removeEventListener("grid:selection-changed", docListener)
  })
})

describe("grid_selection_controller — virt-scroll resilience", () => {
  it("syncs a newly-inserted row's checkbox to its selected state", async () => {
    await tick()
    const ctrl = getController()

    // Pretend row 99 was previously selected (via direct state poke — this
    // simulates: user selected row 99, scrolled past it, scrolled back).
    ctrl._selectedIds.add("99")

    // Now the virt-scroller appends a new row 99 to the rows layer.
    const rowsLayer = document.getElementById("rows")
    const tmp = document.createElement("template")
    tmp.innerHTML = buildRow("99")
    rowsLayer.appendChild(tmp.content.firstElementChild)

    await flushObservers()

    const cb = rowCheckbox("99")
    expect(cb.checked).toBe(true)
    expect(
      document
        .querySelector('[data-grid-row-id="99"]')
        .classList.contains("st-grid__row--selected")
    ).toBe(true)
  })

  it("leaves an inserted UNSELECTED row's checkbox unchecked", async () => {
    await tick()

    const rowsLayer = document.getElementById("rows")
    const tmp = document.createElement("template")
    tmp.innerHTML = buildRow("100")
    rowsLayer.appendChild(tmp.content.firstElementChild)

    await flushObservers()

    expect(rowCheckbox("100").checked).toBe(false)
  })
})

describe("grid_selection_controller — header checkbox state", () => {
  it("is unchecked + not indeterminate when nothing selected", async () => {
    await tick()
    const headerCb = document.getElementById("header-cb")
    expect(headerCb.checked).toBe(false)
    expect(headerCb.indeterminate).toBe(false)
  })

  it("is indeterminate when partial selection", async () => {
    await tick()
    const cb = rowCheckbox("1")
    cb.checked = true
    change(cb)

    const headerCb = document.getElementById("header-cb")
    expect(headerCb.checked).toBe(false)
    expect(headerCb.indeterminate).toBe(true)
  })

  it("is checked + not indeterminate when all visible rows selected", async () => {
    await tick()
    for (const id of ["1", "2", "3"]) {
      const cb = rowCheckbox(id)
      cb.checked = true
      change(cb)
    }

    const headerCb = document.getElementById("header-cb")
    expect(headerCb.checked).toBe(true)
    expect(headerCb.indeterminate).toBe(false)
  })
})

describe("grid_selection_controller — disconnect cleanup", () => {
  it("disconnects the MutationObserver so later DOM changes don't fire syncs", async () => {
    await tick()
    const ctrl = getController()
    ctrl._selectedIds.add("200")

    // Yank the controller's element. Stimulus calls disconnect() via its
    // own MutationObserver (microtask).
    document.getElementById("grid").remove()
    await flushObservers()

    // We can't easily prove the observer is dead from outside, but the
    // controller's _observer reference should be nulled.
    expect(ctrl._observer).toBeNull()
  })
})
