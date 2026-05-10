import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { Application } from "@hotwired/stimulus"
import GridChooserController from "./grid_chooser_controller.js"

// Wait a tick so Stimulus can attach controllers after Application.start().
const tick = () => new Promise((r) => setTimeout(r, 0))

// Fixture mirrors the public DOM contract: a chooser-rooted grid with a
// trigger button, a hidden menu of column-toggle checkboxes, and a couple
// of header + body cells per column so visibility flips can be observed
// in both rowgroups.
const fixture = `
  <div id="grid" class="st-grid" data-controller="grid-chooser">
    <div class="st-grid__toolbar">
      <button id="trigger"
              type="button"
              data-grid-chooser-target="trigger"
              data-action="click->grid-chooser#toggle">⊞ Columns</button>
    </div>

    <div id="menu"
         data-grid-chooser-target="menu"
         hidden
         role="menu">
      <label>
        <input id="cb-id"
               type="checkbox"
               data-grid-chooser-column="id"
               data-action="change->grid-chooser#toggleColumn"
               checked>
        ID
      </label>
      <label>
        <input id="cb-name"
               type="checkbox"
               data-grid-chooser-column="name"
               data-action="change->grid-chooser#toggleColumn"
               checked>
        Name
      </label>
    </div>

    <div class="st-grid__header" role="rowgroup">
      <div class="st-grid__header-row" role="row">
        <div id="hdr-id" role="columnheader" data-grid-column="id">ID</div>
        <div id="hdr-name" role="columnheader" data-grid-column="name">Name</div>
      </div>
    </div>

    <div class="st-grid__rows" role="rowgroup">
      <div class="st-grid__row" role="row">
        <div id="cell-id-1" role="gridcell" data-grid-column="id">1</div>
        <div id="cell-name-1" role="gridcell" data-grid-column="name">Acme</div>
      </div>
      <div class="st-grid__row" role="row">
        <div id="cell-id-2" role="gridcell" data-grid-column="id">2</div>
        <div id="cell-name-2" role="gridcell" data-grid-column="name">Beta</div>
      </div>
    </div>

    <div id="outside-sibling">outside the grid root entirely</div>
  </div>
`

let application

beforeEach(() => {
  document.body.innerHTML = fixture
  application = Application.start()
  application.register("grid-chooser", GridChooserController)
})

afterEach(() => {
  application.stop()
  document.body.innerHTML = ""
  vi.useRealTimers()
})

const getController = () => {
  const el = document.getElementById("grid")
  return application.getControllerForElementAndIdentifier(el, "grid-chooser")
}

const click = (el) => {
  el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))
}

const mousedown = (el) => {
  el.dispatchEvent(
    new MouseEvent("mousedown", { bubbles: true, cancelable: true })
  )
}

const change = (el) => {
  el.dispatchEvent(new Event("change", { bubbles: true }))
}

const keydown = (key, target = document) => {
  target.dispatchEvent(
    new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })
  )
}

describe("grid_chooser_controller — connection", () => {
  it("connects without error", async () => {
    await tick()
    expect(getController()).toBeTruthy()
  })

  it("menu starts hidden", async () => {
    await tick()
    expect(document.getElementById("menu").hidden).toBe(true)
  })
})

describe("grid_chooser_controller — toggle()", () => {
  it("toggle() shows the menu", async () => {
    await tick()
    click(document.getElementById("trigger"))
    expect(document.getElementById("menu").hidden).toBe(false)
  })

  it("toggle() again hides the menu", async () => {
    await tick()
    const trigger = document.getElementById("trigger")
    click(trigger)
    expect(document.getElementById("menu").hidden).toBe(false)
    click(trigger)
    expect(document.getElementById("menu").hidden).toBe(true)
  })

  it("dispatches grid:chooser-opened when the menu shows", async () => {
    await tick()
    const listener = vi.fn()
    document.addEventListener("grid:chooser-opened", listener)

    click(document.getElementById("trigger"))

    expect(listener).toHaveBeenCalledTimes(1)
    const event = listener.mock.calls[0][0]
    expect(event).toBeInstanceOf(CustomEvent)
    expect(event.bubbles).toBe(true)

    document.removeEventListener("grid:chooser-opened", listener)
  })

  it("dispatches grid:chooser-closed when the menu hides", async () => {
    await tick()
    const listener = vi.fn()
    document.addEventListener("grid:chooser-closed", listener)

    const trigger = document.getElementById("trigger")
    click(trigger) // open
    click(trigger) // close

    expect(listener).toHaveBeenCalledTimes(1)
    const event = listener.mock.calls[0][0]
    expect(event).toBeInstanceOf(CustomEvent)
    expect(event.bubbles).toBe(true)

    document.removeEventListener("grid:chooser-closed", listener)
  })
})

describe("grid_chooser_controller — toggleColumn()", () => {
  it("unchecking sets display:none on header AND body cells", async () => {
    await tick()
    const cb = document.getElementById("cb-name")
    cb.checked = false
    change(cb)

    expect(document.getElementById("hdr-name").style.display).toBe("none")
    expect(document.getElementById("cell-name-1").style.display).toBe("none")
    expect(document.getElementById("cell-name-2").style.display).toBe("none")
  })

  it("does not affect cells of OTHER columns", async () => {
    await tick()
    const cb = document.getElementById("cb-name")
    cb.checked = false
    change(cb)

    expect(document.getElementById("hdr-id").style.display).toBe("")
    expect(document.getElementById("cell-id-1").style.display).toBe("")
    expect(document.getElementById("cell-id-2").style.display).toBe("")
  })

  it("rechecking restores visibility (clears inline display)", async () => {
    await tick()
    const cb = document.getElementById("cb-name")

    cb.checked = false
    change(cb)
    expect(document.getElementById("hdr-name").style.display).toBe("none")

    cb.checked = true
    change(cb)
    expect(document.getElementById("hdr-name").style.display).toBe("")
    expect(document.getElementById("cell-name-1").style.display).toBe("")
    expect(document.getElementById("cell-name-2").style.display).toBe("")
  })

  it("dispatches grid:column-visibility-changed with column + visible:false", async () => {
    await tick()
    const listener = vi.fn()
    document.addEventListener("grid:column-visibility-changed", listener)

    const cb = document.getElementById("cb-name")
    cb.checked = false
    change(cb)

    expect(listener).toHaveBeenCalledTimes(1)
    expect(listener.mock.calls[0][0].detail).toEqual({
      column: "name",
      visible: false,
    })

    document.removeEventListener("grid:column-visibility-changed", listener)
  })

  it("dispatches grid:column-visibility-changed with visible:true on recheck", async () => {
    await tick()
    const listener = vi.fn()
    document.addEventListener("grid:column-visibility-changed", listener)

    const cb = document.getElementById("cb-id")
    cb.checked = false
    change(cb)
    cb.checked = true
    change(cb)

    expect(listener).toHaveBeenCalledTimes(2)
    expect(listener.mock.calls[0][0].detail).toEqual({
      column: "id",
      visible: false,
    })
    expect(listener.mock.calls[1][0].detail).toEqual({
      column: "id",
      visible: true,
    })

    document.removeEventListener("grid:column-visibility-changed", listener)
  })

  it("the dispatched event is a CustomEvent that bubbles from the controller element", async () => {
    await tick()
    const elListener = vi.fn()
    const el = document.getElementById("grid")
    el.addEventListener("grid:column-visibility-changed", elListener)

    const cb = document.getElementById("cb-id")
    cb.checked = false
    change(cb)

    expect(elListener).toHaveBeenCalledTimes(1)
    const event = elListener.mock.calls[0][0]
    expect(event).toBeInstanceOf(CustomEvent)
    expect(event.bubbles).toBe(true)

    el.removeEventListener("grid:column-visibility-changed", elListener)
  })
})

describe("grid_chooser_controller — outside-click closes menu", () => {
  it("mousedown outside menu and trigger closes the menu", async () => {
    await tick()
    click(document.getElementById("trigger"))
    expect(document.getElementById("menu").hidden).toBe(false)

    mousedown(document.getElementById("outside-sibling"))

    expect(document.getElementById("menu").hidden).toBe(true)
  })

  it("mousedown INSIDE the menu does NOT close it", async () => {
    await tick()
    click(document.getElementById("trigger"))
    expect(document.getElementById("menu").hidden).toBe(false)

    mousedown(document.getElementById("cb-id"))

    expect(document.getElementById("menu").hidden).toBe(false)
  })

  it("mousedown on the trigger does NOT close via outside-click logic (toggle owns it)", async () => {
    await tick()
    click(document.getElementById("trigger")) // open
    expect(document.getElementById("menu").hidden).toBe(false)

    // A bare mousedown on the trigger should NOT trigger the document
    // listener's close path. The toggle() click handler is what owns the
    // open/close cycle for the trigger.
    mousedown(document.getElementById("trigger"))

    expect(document.getElementById("menu").hidden).toBe(false)
  })

  it("does not close on outside mousedown when menu is already closed", async () => {
    // The document listeners should only be attached while the menu is
    // open; closing again would otherwise re-dispatch grid:chooser-closed.
    await tick()
    const listener = vi.fn()
    document.addEventListener("grid:chooser-closed", listener)

    mousedown(document.getElementById("outside-sibling"))

    expect(listener).not.toHaveBeenCalled()

    document.removeEventListener("grid:chooser-closed", listener)
  })
})

describe("grid_chooser_controller — Escape closes menu", () => {
  it("Escape closes the menu when open", async () => {
    await tick()
    click(document.getElementById("trigger"))
    expect(document.getElementById("menu").hidden).toBe(false)

    keydown("Escape")

    expect(document.getElementById("menu").hidden).toBe(true)
  })

  it("Escape dispatches grid:chooser-closed", async () => {
    await tick()
    click(document.getElementById("trigger"))

    const listener = vi.fn()
    document.addEventListener("grid:chooser-closed", listener)

    keydown("Escape")

    expect(listener).toHaveBeenCalledTimes(1)

    document.removeEventListener("grid:chooser-closed", listener)
  })

  it("Escape does nothing when menu is closed (no listener attached)", async () => {
    await tick()
    const listener = vi.fn()
    document.addEventListener("grid:chooser-closed", listener)

    keydown("Escape")

    expect(listener).not.toHaveBeenCalled()

    document.removeEventListener("grid:chooser-closed", listener)
  })

  it("non-Escape keys do nothing", async () => {
    await tick()
    click(document.getElementById("trigger"))
    expect(document.getElementById("menu").hidden).toBe(false)

    keydown("Enter")
    keydown("a")
    keydown(" ")

    expect(document.getElementById("menu").hidden).toBe(false)
  })
})

describe("grid_chooser_controller — disconnect cleanup", () => {
  it("removes document listeners so no late events fire after unmount", async () => {
    await tick()
    // Open so the document listeners are attached.
    click(document.getElementById("trigger"))

    const closedListener = vi.fn()
    document.addEventListener("grid:chooser-closed", closedListener)

    const el = document.getElementById("grid")
    el.remove()
    // Stimulus disconnect runs via MutationObserver (microtask).
    await Promise.resolve()
    await Promise.resolve()

    // Both outside-click and Escape paths should be torn down.
    mousedown(document.body)
    keydown("Escape")

    expect(closedListener).not.toHaveBeenCalled()

    document.removeEventListener("grid:chooser-closed", closedListener)
  })

  it("disconnect with menu closed is also a no-op (idempotent detach)", async () => {
    await tick()
    // Menu was never opened — listeners should never have been attached.
    // Disconnecting must not throw.
    const el = document.getElementById("grid")
    expect(() => el.remove()).not.toThrow()
    await Promise.resolve()
    await Promise.resolve()
  })
})
