import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { Application } from "@hotwired/stimulus"
import GridWindowController from "./grid_window_controller.js"

// Wait a tick so Stimulus can attach controllers after Application.start().
const tick = () => new Promise((r) => setTimeout(r, 0))
// Drain microtasks (Promise chains in fetch handlers).
const flush = async () => {
  for (let i = 0; i < 5; i++) {
    await Promise.resolve()
  }
}

// Build a minimal grid DOM with the structure grid-window expects. The real
// partial doesn't yet emit the viewport/spacer wrappers (phase 3 wires that),
// so we hand-roll the DOM here.
const fixture = ({ total = 1000, rowHeight = 40, buffer = 20 } = {}) => `
  <div id="grid"
       class="st-grid"
       data-controller="grid-window"
       data-grid-window-url-value="/orders/rows"
       data-grid-window-total-value="${total}"
       data-grid-window-row-height-value="${rowHeight}"
       data-grid-window-buffer-value="${buffer}">
    <div id="viewport"
         class="st-grid__viewport"
         data-grid-window-target="viewport"
         data-action="scroll->grid-window#onScroll">
      <div id="spacer"
           class="st-grid__spacer"
           data-grid-window-target="spacer"></div>
      <div id="rows"
           class="st-grid__rows"
           data-grid-window-target="rows"></div>
    </div>
  </div>
`

let application

// jsdom doesn't compute layout — clientHeight/scrollTop never reflect css.
// We force clientHeight via Object.defineProperty so range math has a real
// viewport size to work with. scrollTop is settable on the element directly.
//
// Must run BEFORE Application.start() so the values are visible during the
// controller's first connect() / _tick() pass.
const setViewport = ({ clientHeight = 400, scrollTop = 0 } = {}) => {
  const vp = document.getElementById("viewport")
  Object.defineProperty(vp, "clientHeight", {
    value: clientHeight,
    configurable: true,
  })
  vp.scrollTop = scrollTop
  return vp
}

// Make rAF synchronous — every onScroll triggers a single immediate _tick.
const flushRaf = () => {
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
    cb()
    return 1
  })
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {})
}

// A deferred — so the test can decide when fetch resolves.
const deferred = () => {
  let resolve, reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const okResponse = (text) => ({
  ok: true,
  status: 200,
  text: () => Promise.resolve(text),
})

const errorResponse = (status = 500) => ({
  ok: false,
  status,
  text: () => Promise.resolve(""),
})

// Composite helper — sets DOM/viewport/fetch BEFORE the controller connects,
// then starts Stimulus and waits a tick for connect() to run.
const start = async ({
  fixtureOpts = {},
  viewport = {},
  fetchImpl = () => new Promise(() => {}),
  rafSync = true,
} = {}) => {
  document.body.innerHTML = fixture(fixtureOpts)
  setViewport(viewport)
  if (rafSync) flushRaf()
  global.fetch = vi.fn(fetchImpl)
  application = Application.start()
  application.register("grid-window", GridWindowController)
  await tick()
}

afterEach(() => {
  if (application) application.stop()
  application = null
  document.body.innerHTML = ""
  vi.restoreAllMocks()
  vi.useRealTimers()
})

const getController = () =>
  application.getControllerForElementAndIdentifier(
    document.getElementById("grid"),
    "grid-window"
  )

describe("grid_window_controller — connection + spacer", () => {
  it("connects without error", async () => {
    await start({ viewport: { clientHeight: 400, scrollTop: 0 } })
    expect(getController()).toBeTruthy()
  })

  it("sets spacer height to total × rowHeight on connect", async () => {
    await start({ viewport: { clientHeight: 400, scrollTop: 0 } })
    // total=1000, rowHeight=40 from default fixture
    expect(document.getElementById("spacer").style.height).toBe("40000px")
  })

  it("re-applies spacer height after disconnect/reconnect", async () => {
    await start({ viewport: { clientHeight: 400, scrollTop: 0 } })

    // Yank and re-insert the same element (Stimulus disconnects + reconnects).
    const grid = document.getElementById("grid")
    const parent = grid.parentNode
    parent.removeChild(grid)
    await Promise.resolve()
    parent.appendChild(grid)
    await tick()

    expect(document.getElementById("spacer").style.height).toBe("40000px")
  })
})

describe("grid_window_controller — initial fetch on connect", () => {
  it("fires an initial fetch with offset 0 and a limit covering buffer + viewport rows", async () => {
    await start({ viewport: { clientHeight: 400, scrollTop: 0 } })

    // viewport=400px, rowHeight=40 -> 10 visible rows, +20 buffer below = 30
    // wantedFirst = max(0, 0 - 20) = 0
    // wantedLast  = min(999, 10 + 20) = 30
    // limit = 31, offset = 0
    expect(global.fetch).toHaveBeenCalledTimes(1)
    const url = global.fetch.mock.calls[0][0]
    expect(url).toContain("/orders/rows")
    expect(url).toContain("offset=0")
    expect(url).toContain("limit=31")
  })

  it("passes an AbortSignal so the fetch is cancellable", async () => {
    await start({ viewport: { clientHeight: 400, scrollTop: 0 } })

    const opts = global.fetch.mock.calls[0][1]
    expect(opts.signal).toBeDefined()
    expect(opts.signal).toBeInstanceOf(AbortSignal)
  })
})

describe("grid_window_controller — visible range computation", () => {
  it("computes correct firstVisible/lastVisible from scrollTop", async () => {
    const events = []
    document.addEventListener("grid:window-changed", (e) =>
      events.push(e.detail)
    )

    await start({ viewport: { clientHeight: 400, scrollTop: 4000 } })

    // scrollTop=4000, rowHeight=40 -> firstVisible = floor(4000/40) = 100
    // lastVisible = ceil((4000+400)/40) = 110
    expect(events.length).toBeGreaterThan(0)
    expect(events[0].firstVisible).toBe(100)
    expect(events[0].lastVisible).toBe(110)
    expect(events[0].total).toBe(1000)
  })

  it("clamps wantedFirst to >= 0 (top of grid)", async () => {
    await start({ viewport: { clientHeight: 400, scrollTop: 0 } })
    const url = global.fetch.mock.calls[0][0]
    expect(url).toContain("offset=0")
  })

  it("clamps wantedLast to <= total - 1 (bottom of grid)", async () => {
    // total=1000 rows, rowHeight=40 -> total height=40000.
    // Viewport at scrollTop=39000, 400px tall.
    await start({ viewport: { clientHeight: 400, scrollTop: 39000 } })

    const url = global.fetch.mock.calls[0][0]
    // firstVisible = 975, lastVisible = ceil(39400/40) = 985
    // wantedFirst = 955, wantedLast = min(999, 985+20) = 999 (clamped)
    // limit = 999 - 955 + 1 = 45
    expect(url).toContain("offset=955")
    expect(url).toContain("limit=45")
  })

  it("extends wantedFirst/wantedLast by buffer above and below", async () => {
    await start({ viewport: { clientHeight: 400, scrollTop: 4000 } })

    const url = global.fetch.mock.calls[0][0]
    // firstVisible = 100, lastVisible = 110, buffer = 20
    // wantedFirst = 80, wantedLast = 130 -> limit = 51
    expect(url).toContain("offset=80")
    expect(url).toContain("limit=51")
  })
})

describe("grid_window_controller — skeletons", () => {
  it("injects skeleton rows immediately when a fetch starts", async () => {
    await start({ viewport: { clientHeight: 400, scrollTop: 0 } })

    const skeletons = document
      .getElementById("rows")
      .querySelectorAll(".st-grid__row--skeleton")
    expect(skeletons.length).toBe(31)
  })

  it("positions skeletons at index × rowHeight via translateY", async () => {
    await start({ viewport: { clientHeight: 400, scrollTop: 4000 } })

    // wantedFirst = 80; the first skeleton sits at translateY(3200px).
    const first = document
      .getElementById("rows")
      .querySelector(".st-grid__row--skeleton")
    expect(first.style.transform).toBe("translateY(3200px)")
    expect(first.getAttribute("data-grid-row-index")).toBe("80")
    expect(first.getAttribute("aria-busy")).toBe("true")
  })

  it("replaces skeletons with response HTML on fetch success", async () => {
    const d = deferred()
    await start({
      viewport: { clientHeight: 400, scrollTop: 0 },
      fetchImpl: () => d.promise,
    })

    expect(
      document.querySelectorAll(".st-grid__row--skeleton").length
    ).toBeGreaterThan(0)

    d.resolve(
      okResponse(
        '<div class="st-grid__row real-row" role="row" data-grid-row-index="0">A</div>'
      )
    )
    await flush()

    expect(document.querySelectorAll(".st-grid__row--skeleton").length).toBe(0)
    expect(document.querySelectorAll(".real-row").length).toBe(1)
  })
})

describe("grid_window_controller — events", () => {
  it("dispatches grid:window-fetched on success with offset and limit", async () => {
    const d = deferred()
    const listener = vi.fn()
    document.addEventListener("grid:window-fetched", listener)

    await start({
      viewport: { clientHeight: 400, scrollTop: 0 },
      fetchImpl: () => d.promise,
    })
    d.resolve(okResponse(""))
    await flush()

    expect(listener).toHaveBeenCalledTimes(1)
    expect(listener.mock.calls[0][0].detail).toEqual({ offset: 0, limit: 31 })
    expect(listener.mock.calls[0][0].bubbles).toBe(true)

    document.removeEventListener("grid:window-fetched", listener)
  })

  it("dispatches grid:window-failed on non-OK HTTP", async () => {
    const d = deferred()
    const listener = vi.fn()
    document.addEventListener("grid:window-failed", listener)

    await start({
      viewport: { clientHeight: 400, scrollTop: 0 },
      fetchImpl: () => d.promise,
    })
    d.resolve(errorResponse(500))
    await flush()

    expect(listener).toHaveBeenCalledTimes(1)
    const detail = listener.mock.calls[0][0].detail
    expect(detail.offset).toBe(0)
    expect(detail.limit).toBe(31)
    expect(detail.error).toContain("500")

    document.removeEventListener("grid:window-failed", listener)
  })

  it("dispatches grid:window-failed on network error", async () => {
    const d = deferred()
    const listener = vi.fn()
    document.addEventListener("grid:window-failed", listener)

    await start({
      viewport: { clientHeight: 400, scrollTop: 0 },
      fetchImpl: () => d.promise,
    })
    d.reject(new Error("net down"))
    await flush()

    expect(listener).toHaveBeenCalledTimes(1)
    expect(listener.mock.calls[0][0].detail.error).toBe("net down")

    document.removeEventListener("grid:window-failed", listener)
  })

  it("does NOT dispatch grid:window-fetched or -failed on abort", async () => {
    let firstSignal
    const firstDeferred = deferred()
    const secondDeferred = deferred()
    let callCount = 0

    const fetched = vi.fn()
    const failed = vi.fn()
    document.addEventListener("grid:window-fetched", fetched)
    document.addEventListener("grid:window-failed", failed)

    await start({
      viewport: { clientHeight: 400, scrollTop: 0 },
      fetchImpl: (url, opts) => {
        callCount++
        if (callCount === 1) {
          firstSignal = opts.signal
          return firstDeferred.promise
        }
        return secondDeferred.promise
      },
    })
    expect(global.fetch).toHaveBeenCalledTimes(1)

    // Scroll far enough that the in-flight range no longer satisfies the new
    // wanted range — controller aborts the first fetch.
    setViewport({ clientHeight: 400, scrollTop: 20000 })
    document.getElementById("viewport").dispatchEvent(new Event("scroll"))

    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(firstSignal.aborted).toBe(true)

    // Mirror real fetch's behavior: aborted fetch rejects with AbortError.
    const abortErr = new Error("aborted")
    abortErr.name = "AbortError"
    firstDeferred.reject(abortErr)
    await flush()

    expect(fetched).not.toHaveBeenCalled()
    expect(failed).not.toHaveBeenCalled()

    document.removeEventListener("grid:window-fetched", fetched)
    document.removeEventListener("grid:window-failed", failed)
  })

  it("dispatches grid:window-changed on every tick (rAF flush)", async () => {
    const listener = vi.fn()
    document.addEventListener("grid:window-changed", listener)

    await start({ viewport: { clientHeight: 400, scrollTop: 0 } })
    expect(listener).toHaveBeenCalledTimes(1)

    setViewport({ clientHeight: 400, scrollTop: 4000 })
    document.getElementById("viewport").dispatchEvent(new Event("scroll"))
    expect(listener).toHaveBeenCalledTimes(2)

    document.removeEventListener("grid:window-changed", listener)
  })
})

describe("grid_window_controller — rAF throttling and coalescing", () => {
  it("throttles rapid scroll events through rAF (one calc per frame)", async () => {
    // Manually-controlled rAF queue — multiple scroll events should share a
    // single rAF callback.
    let pending = []
    const rafSpy = (cb) => {
      pending.push(cb)
      return pending.length
    }

    // We can't use start()'s rafSync mode here. Instead, set up the DOM and
    // viewport, install our manual rAF, then start the app.
    document.body.innerHTML = fixture()
    setViewport({ clientHeight: 400, scrollTop: 0 })
    vi.spyOn(window, "requestAnimationFrame").mockImplementation(rafSpy)
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {})
    global.fetch = vi.fn(() => new Promise(() => {}))
    application = Application.start()
    application.register("grid-window", GridWindowController)
    await tick()

    // Initial connect _tick runs synchronously (not via rAF) — fetch fired once.
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(pending.length).toBe(0)

    const vp = document.getElementById("viewport")
    // 5 rapid scroll events — only one rAF callback should be queued.
    for (let i = 0; i < 5; i++) {
      vp.scrollTop = 1000 + i * 10
      vp.dispatchEvent(new Event("scroll"))
    }
    expect(pending.length).toBe(1)

    // Flush the single rAF — only ONE additional tick happens.
    pending.forEach((cb) => cb())
    pending = []

    // Another rapid burst — again coalesced to one rAF.
    for (let i = 0; i < 5; i++) {
      vp.scrollTop = 5000 + i * 10
      vp.dispatchEvent(new Event("scroll"))
    }
    expect(pending.length).toBe(1)
  })

  it("coalesces: a tick whose wanted range is satisfied by the in-flight fetch does NOT fire another fetch", async () => {
    // Start at scrollTop=0 — first fetch covers offset=0, limit=31 (rows 0..30).
    await start({ viewport: { clientHeight: 400, scrollTop: 0 } })
    expect(global.fetch).toHaveBeenCalledTimes(1)

    // Re-fire the scroll event without changing scrollTop. The second tick
    // computes the exact same wanted range — fully satisfied by the in-flight
    // fetch — so no new fetch is fired.
    document.getElementById("viewport").dispatchEvent(new Event("scroll"))
    expect(global.fetch).toHaveBeenCalledTimes(1)
  })

  it("aborts in-flight fetch and fires new one when wanted range extends past it", async () => {
    let firstSignal
    await start({
      viewport: { clientHeight: 400, scrollTop: 0 },
      fetchImpl: (url, opts) => {
        if (!firstSignal) firstSignal = opts.signal
        return new Promise(() => {})
      },
    })
    expect(global.fetch).toHaveBeenCalledTimes(1)

    setViewport({ clientHeight: 400, scrollTop: 20000 })
    document.getElementById("viewport").dispatchEvent(new Event("scroll"))

    expect(firstSignal.aborted).toBe(true)
    expect(global.fetch).toHaveBeenCalledTimes(2)
  })
})

describe("grid_window_controller — disconnect cleanup", () => {
  it("aborts the in-flight fetch on disconnect", async () => {
    let signal
    await start({
      viewport: { clientHeight: 400, scrollTop: 0 },
      fetchImpl: (url, opts) => {
        signal = opts.signal
        return new Promise(() => {})
      },
    })
    expect(signal).toBeDefined()
    expect(signal.aborted).toBe(false)

    // Yank to trigger disconnect.
    document.getElementById("grid").remove()
    await Promise.resolve()
    await Promise.resolve()

    expect(signal.aborted).toBe(true)
  })

  it("cancels any pending rAF on disconnect (no late tick)", async () => {
    // Manual rAF queue so we can verify cancelAnimationFrame is called.
    document.body.innerHTML = fixture()
    setViewport({ clientHeight: 400, scrollTop: 0 })

    const cancels = []
    let nextId = 1
    vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => nextId++)
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation((id) =>
      cancels.push(id)
    )
    global.fetch = vi.fn(() => new Promise(() => {}))
    application = Application.start()
    application.register("grid-window", GridWindowController)
    await tick()

    // Schedule a frame via scroll, but don't flush it.
    document.getElementById("viewport").dispatchEvent(new Event("scroll"))

    document.getElementById("grid").remove()
    await Promise.resolve()
    await Promise.resolve()

    expect(cancels.length).toBe(1)
  })

  it("does NOT dispatch grid:window-failed when disconnect-aborted fetch later rejects", async () => {
    const d = deferred()
    const failed = vi.fn()
    document.addEventListener("grid:window-failed", failed)

    await start({
      viewport: { clientHeight: 400, scrollTop: 0 },
      fetchImpl: () => d.promise,
    })

    document.getElementById("grid").remove()
    await Promise.resolve()
    await Promise.resolve()

    const abortErr = new Error("aborted")
    abortErr.name = "AbortError"
    d.reject(abortErr)
    await flush()

    expect(failed).not.toHaveBeenCalled()
    document.removeEventListener("grid:window-failed", failed)
  })
})

describe("grid_window_controller — _buildQueryParams extension point", () => {
  it("emits offset and limit by default", async () => {
    await start({ viewport: { clientHeight: 400, scrollTop: 0 } })

    const url = global.fetch.mock.calls[0][0]
    const qs = url.split("?")[1]
    const params = new URLSearchParams(qs)
    expect(params.get("offset")).toBe("0")
    expect(params.get("limit")).toBe("31")
    const keys = Array.from(params.keys()).sort()
    expect(keys).toEqual(["limit", "offset"])
  })
})
