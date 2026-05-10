import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { Application } from "@hotwired/stimulus"
import GridCellEditController from "./grid_cell_edit_controller.js"

// Wait a tick so Stimulus can attach controllers after Application.start().
const tick = () => new Promise((r) => setTimeout(r, 0))

// A flushed-microtasks helper for awaiting a chained promise (then/then) inside
// the controller after a fetch resolves. Two awaits cover two .then steps
// (response, then response.text/json).
const flushPromises = async () => {
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
}

const fixture = `
  <div id="cell"
       class="st-grid__cell"
       role="gridcell"
       data-controller="grid-cell-edit"
       data-grid-cell-edit-url-value="/orders/42"
       data-grid-cell-edit-method-value="patch"
       data-grid-cell-edit-field-value="total"
       data-grid-cell-edit-original-value-value="1240.00"
       data-action="dblclick->grid-cell-edit#start">1240.00</div>
`

let application

beforeEach(() => {
  document.head.innerHTML = ""
  document.body.innerHTML = fixture
  application = Application.start()
  application.register("grid-cell-edit", GridCellEditController)
})

afterEach(() => {
  application.stop()
  document.body.innerHTML = ""
  document.head.innerHTML = ""
  vi.useRealTimers()
  vi.restoreAllMocks()
  delete global.fetch
})

const getController = () => {
  const el = document.getElementById("cell")
  return application.getControllerForElementAndIdentifier(el, "grid-cell-edit")
}

const getCell = () => document.getElementById("cell")

const dblclick = (el) => {
  el.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, cancelable: true }))
}

const keydown = (el, key) => {
  el.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }))
}

const mockFetchOk = (body = "<div>ok</div>") =>
  vi.fn(() =>
    Promise.resolve({
      ok: true,
      status: 200,
      text: () => Promise.resolve(body),
      json: () => Promise.resolve({}),
    }),
  )

const mockFetch422 = (message = "must be > 0") =>
  vi.fn(() =>
    Promise.resolve({
      ok: false,
      status: 422,
      text: () => Promise.resolve(JSON.stringify({ message })),
      json: () => Promise.resolve({ message }),
    }),
  )

const mockFetch500 = () =>
  vi.fn(() =>
    Promise.resolve({
      ok: false,
      status: 500,
      text: () => Promise.resolve("server error"),
      json: () => Promise.resolve({}),
    }),
  )

const mockFetchReject = (err = new Error("network down")) =>
  vi.fn(() => Promise.reject(err))

describe("grid_cell_edit_controller — connection", () => {
  it("connects without error", async () => {
    await tick()
    expect(getController()).toBeTruthy()
  })

  it("reads url, method, field, originalValue values", async () => {
    await tick()
    const ctrl = getController()
    expect(ctrl.urlValue).toBe("/orders/42")
    expect(ctrl.methodValue).toBe("patch")
    expect(ctrl.fieldValue).toBe("total")
    expect(ctrl.originalValueValue).toBe("1240.00")
  })

  it("methodValue defaults to 'patch' when not present", async () => {
    document.body.innerHTML = `
      <div id="cell"
           data-controller="grid-cell-edit"
           data-grid-cell-edit-url-value="/orders/1"
           data-grid-cell-edit-field-value="name"
           data-grid-cell-edit-original-value-value="hi">hi</div>
    `
    await tick()
    const el = document.getElementById("cell")
    const ctrl = application.getControllerForElementAndIdentifier(el, "grid-cell-edit")
    expect(ctrl.methodValue).toBe("patch")
  })
})

describe("grid_cell_edit_controller — start()", () => {
  it("swaps cell content for an input pre-populated with the original value", async () => {
    await tick()
    dblclick(getCell())
    const input = getCell().querySelector("input")
    expect(input).toBeTruthy()
    expect(input.value).toBe("1240.00")
    expect(input.tagName).toBe("INPUT")
  })

  it("clears prior text content from the cell when entering edit mode", async () => {
    await tick()
    dblclick(getCell())
    // Cell text node "1240.00" should be gone — only the input remains.
    expect(getCell().textContent.replace(/\s/g, "")).toBe("")
  })

  it("focuses the input and selects all of its text", async () => {
    await tick()
    dblclick(getCell())
    const input = getCell().querySelector("input")
    expect(document.activeElement).toBe(input)
    expect(input.selectionStart).toBe(0)
    expect(input.selectionEnd).toBe(input.value.length)
  })

  it("dispatches grid:cell-edit-started with { field }", async () => {
    await tick()
    const listener = vi.fn()
    document.addEventListener("grid:cell-edit-started", listener)

    dblclick(getCell())

    expect(listener).toHaveBeenCalledTimes(1)
    const event = listener.mock.calls[0][0]
    expect(event).toBeInstanceOf(CustomEvent)
    expect(event.bubbles).toBe(true)
    expect(event.detail).toEqual({ field: "total" })
    document.removeEventListener("grid:cell-edit-started", listener)
  })

  it("does not double-mount when start is called twice in a row", async () => {
    await tick()
    const listener = vi.fn()
    document.addEventListener("grid:cell-edit-started", listener)

    dblclick(getCell())
    dblclick(getCell())

    const inputs = getCell().querySelectorAll("input")
    expect(inputs).toHaveLength(1)
    expect(listener).toHaveBeenCalledTimes(1)
    document.removeEventListener("grid:cell-edit-started", listener)
  })

  it("adds the .st-grid__cell--editing class while editing", async () => {
    await tick()
    dblclick(getCell())
    expect(getCell().classList.contains("st-grid__cell--editing")).toBe(true)
  })
})

describe("grid_cell_edit_controller — keyboard", () => {
  it("Enter triggers save (calls fetch)", async () => {
    global.fetch = mockFetchOk()
    await tick()
    dblclick(getCell())
    const input = getCell().querySelector("input")
    input.value = "1500.00"
    keydown(input, "Enter")
    expect(global.fetch).toHaveBeenCalledTimes(1)
  })

  it("Tab triggers save (calls fetch)", async () => {
    global.fetch = mockFetchOk()
    await tick()
    dblclick(getCell())
    const input = getCell().querySelector("input")
    input.value = "1500.00"
    keydown(input, "Tab")
    expect(global.fetch).toHaveBeenCalledTimes(1)
  })

  it("Escape triggers cancel (no fetch)", async () => {
    global.fetch = mockFetchOk()
    await tick()
    dblclick(getCell())
    const input = getCell().querySelector("input")
    input.value = "9999"
    keydown(input, "Escape")

    expect(global.fetch).not.toHaveBeenCalled()
    // Cell restored to original value — no input present
    expect(getCell().querySelector("input")).toBeNull()
    expect(getCell().textContent.trim()).toBe("1240.00")
  })

  it("non-handled keys (e.g. 'a') do not save or cancel", async () => {
    global.fetch = mockFetchOk()
    await tick()
    dblclick(getCell())
    const input = getCell().querySelector("input")
    input.value = "1500"
    keydown(input, "a")

    expect(global.fetch).not.toHaveBeenCalled()
    expect(getCell().querySelector("input")).toBeTruthy()
  })
})

describe("grid_cell_edit_controller — save()", () => {
  it("fetches the configured URL with the configured method (uppercased)", async () => {
    global.fetch = mockFetchOk()
    await tick()
    dblclick(getCell())
    const input = getCell().querySelector("input")
    input.value = "1500.00"
    keydown(input, "Enter")

    expect(global.fetch).toHaveBeenCalledTimes(1)
    const [url, init] = global.fetch.mock.calls[0]
    expect(url).toBe("/orders/42")
    expect(init.method).toBe("PATCH")
  })

  it("sends Accept header for turbo-stream + html", async () => {
    global.fetch = mockFetchOk()
    await tick()
    dblclick(getCell())
    const input = getCell().querySelector("input")
    keydown(input, "Enter")

    const [, init] = global.fetch.mock.calls[0]
    expect(init.headers["Accept"]).toBe("text/vnd.turbo-stream.html, text/html")
  })

  it("sends body as JSON with { [field]: value } when no paramKey", async () => {
    global.fetch = mockFetchOk()
    await tick()
    dblclick(getCell())
    const input = getCell().querySelector("input")
    input.value = "1500.00"
    keydown(input, "Enter")

    const [, init] = global.fetch.mock.calls[0]
    expect(init.headers["Content-Type"]).toBe("application/json")
    const body = JSON.parse(init.body)
    expect(body).toEqual({ total: "1500.00" })
  })

  it("wraps body under paramKey when paramKey value is set", async () => {
    document.body.innerHTML = `
      <div id="cell"
           data-controller="grid-cell-edit"
           data-grid-cell-edit-url-value="/orders/42"
           data-grid-cell-edit-method-value="put"
           data-grid-cell-edit-field-value="total"
           data-grid-cell-edit-param-key-value="order"
           data-grid-cell-edit-original-value-value="1240.00"
           data-action="dblclick->grid-cell-edit#start">1240.00</div>
    `
    global.fetch = mockFetchOk()
    await tick()
    await tick()
    const cell = document.getElementById("cell")
    cell.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, cancelable: true }))
    const input = cell.querySelector("input")
    expect(input).toBeTruthy()
    input.value = "1500.00"
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))

    const [url, init] = global.fetch.mock.calls[0]
    expect(url).toBe("/orders/42")
    expect(init.method).toBe("PUT")
    const body = JSON.parse(init.body)
    expect(body).toEqual({ order: { total: "1500.00" } })
  })

  it("includes X-CSRF-Token when meta tag is present", async () => {
    const meta = document.createElement("meta")
    meta.name = "csrf-token"
    meta.content = "abc123token"
    document.head.appendChild(meta)

    global.fetch = mockFetchOk()
    await tick()
    dblclick(getCell())
    const input = getCell().querySelector("input")
    keydown(input, "Enter")

    const [, init] = global.fetch.mock.calls[0]
    expect(init.headers["X-CSRF-Token"]).toBe("abc123token")
  })

  it("does not include X-CSRF-Token when no meta tag", async () => {
    global.fetch = mockFetchOk()
    await tick()
    dblclick(getCell())
    const input = getCell().querySelector("input")
    keydown(input, "Enter")

    const [, init] = global.fetch.mock.calls[0]
    expect(init.headers["X-CSRF-Token"]).toBeUndefined()
  })

  it("on success dispatches grid:cell-saved with { field, value, url }", async () => {
    global.fetch = mockFetchOk("<div>row html</div>")
    const listener = vi.fn()
    document.addEventListener("grid:cell-saved", listener)

    await tick()
    dblclick(getCell())
    const input = getCell().querySelector("input")
    input.value = "1500.00"
    keydown(input, "Enter")

    await flushPromises()

    expect(listener).toHaveBeenCalledTimes(1)
    const event = listener.mock.calls[0][0]
    expect(event).toBeInstanceOf(CustomEvent)
    expect(event.bubbles).toBe(true)
    expect(event.detail.field).toBe("total")
    expect(event.detail.value).toBe("1500.00")
    expect(event.detail.url).toBe("/orders/42")
    document.removeEventListener("grid:cell-saved", listener)
  })

  it("on success the cell exits edit mode and shows the new value", async () => {
    global.fetch = mockFetchOk()
    await tick()
    dblclick(getCell())
    const input = getCell().querySelector("input")
    input.value = "1500.00"
    keydown(input, "Enter")

    await flushPromises()

    expect(getCell().querySelector("input")).toBeNull()
    expect(getCell().classList.contains("st-grid__cell--editing")).toBe(false)
    expect(getCell().textContent.trim()).toBe("1500.00")
  })

  it("adds .st-grid__cell--saving class while in-flight", async () => {
    let resolveFetch
    global.fetch = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveFetch = () =>
            resolve({
              ok: true,
              status: 200,
              text: () => Promise.resolve("ok"),
              json: () => Promise.resolve({}),
            })
        }),
    )
    await tick()
    dblclick(getCell())
    const input = getCell().querySelector("input")
    input.value = "1500.00"
    keydown(input, "Enter")

    expect(getCell().classList.contains("st-grid__cell--saving")).toBe(true)

    resolveFetch()
    await flushPromises()

    expect(getCell().classList.contains("st-grid__cell--saving")).toBe(false)
  })

  it("on 422 dispatches grid:cell-failed with { field, error, status } and keeps editor open", async () => {
    global.fetch = mockFetch422("must be > 0")
    const listener = vi.fn()
    document.addEventListener("grid:cell-failed", listener)

    await tick()
    dblclick(getCell())
    const input = getCell().querySelector("input")
    input.value = "-5"
    keydown(input, "Enter")

    await flushPromises()

    expect(listener).toHaveBeenCalledTimes(1)
    const event = listener.mock.calls[0][0]
    expect(event).toBeInstanceOf(CustomEvent)
    expect(event.bubbles).toBe(true)
    expect(event.detail.field).toBe("total")
    expect(event.detail.error).toBe("must be > 0")
    expect(event.detail.status).toBe(422)

    // Editor stays open with the bad value.
    const stillEditing = getCell().querySelector("input")
    expect(stillEditing).toBeTruthy()
    expect(stillEditing.value).toBe("-5")
    expect(getCell().classList.contains("st-grid__cell--editing")).toBe(true)
    expect(getCell().classList.contains("st-grid__cell--saving")).toBe(false)
    document.removeEventListener("grid:cell-failed", listener)
  })

  it("on 500 dispatches grid:cell-failed and keeps editor open", async () => {
    global.fetch = mockFetch500()
    const listener = vi.fn()
    document.addEventListener("grid:cell-failed", listener)

    await tick()
    dblclick(getCell())
    const input = getCell().querySelector("input")
    input.value = "1500"
    keydown(input, "Enter")

    await flushPromises()

    expect(listener).toHaveBeenCalledTimes(1)
    expect(listener.mock.calls[0][0].detail.status).toBe(500)
    expect(listener.mock.calls[0][0].detail.field).toBe("total")
    // Editor stays open
    expect(getCell().querySelector("input")).toBeTruthy()
    document.removeEventListener("grid:cell-failed", listener)
  })

  it("on network error dispatches grid:cell-failed and keeps editor open", async () => {
    global.fetch = mockFetchReject(new Error("offline"))
    const listener = vi.fn()
    document.addEventListener("grid:cell-failed", listener)

    await tick()
    dblclick(getCell())
    const input = getCell().querySelector("input")
    input.value = "1500"
    keydown(input, "Enter")

    await flushPromises()

    expect(listener).toHaveBeenCalledTimes(1)
    const event = listener.mock.calls[0][0]
    expect(event.detail.field).toBe("total")
    expect(event.detail.error).toBeTruthy()
    // Editor still open so user can retry.
    expect(getCell().querySelector("input")).toBeTruthy()
    expect(getCell().classList.contains("st-grid__cell--saving")).toBe(false)
    document.removeEventListener("grid:cell-failed", listener)
  })

  it("save() called when not editing is a no-op (no fetch)", async () => {
    global.fetch = mockFetchOk()
    await tick()
    const ctrl = getController()
    ctrl.save()
    expect(global.fetch).not.toHaveBeenCalled()
  })
})

describe("grid_cell_edit_controller — cancel()", () => {
  it("restores the original cell value, makes no fetch", async () => {
    global.fetch = mockFetchOk()
    await tick()
    dblclick(getCell())
    const input = getCell().querySelector("input")
    input.value = "garbage"

    const ctrl = getController()
    ctrl.cancel()

    expect(global.fetch).not.toHaveBeenCalled()
    expect(getCell().querySelector("input")).toBeNull()
    expect(getCell().textContent.trim()).toBe("1240.00")
    expect(getCell().classList.contains("st-grid__cell--editing")).toBe(false)
  })

  it("dispatches grid:cell-edit-cancelled with { field }", async () => {
    await tick()
    const listener = vi.fn()
    document.addEventListener("grid:cell-edit-cancelled", listener)

    dblclick(getCell())
    const ctrl = getController()
    ctrl.cancel()

    expect(listener).toHaveBeenCalledTimes(1)
    const event = listener.mock.calls[0][0]
    expect(event).toBeInstanceOf(CustomEvent)
    expect(event.bubbles).toBe(true)
    expect(event.detail).toEqual({ field: "total" })
    document.removeEventListener("grid:cell-edit-cancelled", listener)
  })

  it("cancel() called when not editing is a no-op", async () => {
    await tick()
    const listener = vi.fn()
    document.addEventListener("grid:cell-edit-cancelled", listener)

    const ctrl = getController()
    ctrl.cancel()

    expect(listener).not.toHaveBeenCalled()
    document.removeEventListener("grid:cell-edit-cancelled", listener)
  })
})

describe("grid_cell_edit_controller — disconnect cleanup", () => {
  it("does not throw when disconnected mid-edit", async () => {
    await tick()
    dblclick(getCell())
    expect(() => {
      getCell().remove()
    }).not.toThrow()
  })
})
