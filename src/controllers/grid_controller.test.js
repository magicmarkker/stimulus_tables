import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { Application } from "@hotwired/stimulus"
import GridController from "./grid_controller.js"

// Wait a tick so Stimulus can attach controllers after Application.start().
const tick = () => new Promise((r) => setTimeout(r, 0))

const fixture = `
  <div id="grid"
       data-controller="grid"
       data-grid-url-value="/orders"
       data-grid-total-value="100"
       data-grid-row-height-value="44">
    <input id="search" type="search" data-action="input->grid#search">
  </div>
`

let application

beforeEach(() => {
  document.body.innerHTML = fixture
  application = Application.start()
  application.register("grid", GridController)
})

afterEach(() => {
  application.stop()
  document.body.innerHTML = ""
  vi.useRealTimers()
})

const getController = () => {
  const el = document.getElementById("grid")
  return application.getControllerForElementAndIdentifier(el, "grid")
}

describe("grid_controller — connection + values", () => {
  it("connects without error", async () => {
    await tick()
    expect(getController()).toBeTruthy()
  })

  it("reads url, total, rowHeight values with the right types", async () => {
    await tick()
    const ctrl = getController()
    expect(ctrl.urlValue).toBe("/orders")
    expect(ctrl.totalValue).toBe(100)
    expect(typeof ctrl.totalValue).toBe("number")
    expect(ctrl.rowHeightValue).toBe(44)
    expect(typeof ctrl.rowHeightValue).toBe("number")
  })
})

describe("grid_controller — search action", () => {
  it("debounces rapid input and dispatches once after 300ms", async () => {
    vi.useFakeTimers()
    await vi.advanceTimersByTimeAsync(0) // let Stimulus connect
    const listener = vi.fn()
    document.addEventListener("grid:search-changed", listener)

    const input = document.getElementById("search")
    input.value = "a"
    input.dispatchEvent(new Event("input", { bubbles: true }))
    input.value = "ac"
    input.dispatchEvent(new Event("input", { bubbles: true }))
    input.value = "acm"
    input.dispatchEvent(new Event("input", { bubbles: true }))
    input.value = "acme"
    input.dispatchEvent(new Event("input", { bubbles: true }))

    // Before the debounce fires, no events yet.
    expect(listener).not.toHaveBeenCalled()

    vi.advanceTimersByTime(299)
    expect(listener).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1)
    expect(listener).toHaveBeenCalledTimes(1)
    expect(listener.mock.calls[0][0].detail).toEqual({ value: "acme" })

    document.removeEventListener("grid:search-changed", listener)
  })

  it("dispatches a CustomEvent that bubbles", async () => {
    vi.useFakeTimers()
    await vi.advanceTimersByTimeAsync(0)
    const docListener = vi.fn()
    document.addEventListener("grid:search-changed", docListener)

    const input = document.getElementById("search")
    input.value = "hello"
    input.dispatchEvent(new Event("input", { bubbles: true }))
    vi.advanceTimersByTime(300)

    expect(docListener).toHaveBeenCalledTimes(1)
    const event = docListener.mock.calls[0][0]
    expect(event).toBeInstanceOf(CustomEvent)
    expect(event.bubbles).toBe(true)
    expect(event.detail.value).toBe("hello")

    document.removeEventListener("grid:search-changed", docListener)
  })

  it("dispatches from the controller's element", async () => {
    vi.useFakeTimers()
    await vi.advanceTimersByTimeAsync(0)
    const elListener = vi.fn()
    const el = document.getElementById("grid")
    el.addEventListener("grid:search-changed", elListener)

    const input = document.getElementById("search")
    input.value = "x"
    input.dispatchEvent(new Event("input", { bubbles: true }))
    vi.advanceTimersByTime(300)

    expect(elListener).toHaveBeenCalledTimes(1)
  })
})

describe("grid_controller — refresh()", () => {
  it("dispatches grid:state-changed that bubbles", async () => {
    await tick()
    const ctrl = getController()
    const listener = vi.fn()
    document.addEventListener("grid:state-changed", listener)

    ctrl.refresh()

    expect(listener).toHaveBeenCalledTimes(1)
    const event = listener.mock.calls[0][0]
    expect(event).toBeInstanceOf(CustomEvent)
    expect(event.bubbles).toBe(true)

    document.removeEventListener("grid:state-changed", listener)
  })
})

describe("grid_controller — disconnect cleanup", () => {
  it("clears any pending search timer (no late dispatch)", async () => {
    vi.useFakeTimers()
    await vi.advanceTimersByTimeAsync(0)
    const listener = vi.fn()
    document.addEventListener("grid:search-changed", listener)

    const input = document.getElementById("search")
    input.value = "queued"
    input.dispatchEvent(new Event("input", { bubbles: true }))

    // Yank the element out of the DOM — Stimulus will call disconnect().
    document.getElementById("grid").remove()
    // Stimulus disconnect runs via MutationObserver (microtask).
    await Promise.resolve()
    await Promise.resolve()

    vi.advanceTimersByTime(500)

    expect(listener).not.toHaveBeenCalled()
    document.removeEventListener("grid:search-changed", listener)
  })
})
