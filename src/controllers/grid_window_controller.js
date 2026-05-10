import { Controller } from "@hotwired/stimulus"

// grid-window — virtual-scroll engine. Watches the viewport scrollTop, computes
// which rows are needed, and fetches HTML windows from the server. Coalesces
// rapid scrolls behind requestAnimationFrame and a single AbortController so we
// never have two competing fetches in flight, and we never thrash the DOM
// faster than the browser can paint. See design.md §1.5, §3, §4.3, §5.
//
// Positioning: rows (real and skeleton) use `transform: translateY(<n>px)` per
// design.md §3 ("Rows are absolute-positioned via transform — GPU-accelerated").
// The server computes the transform for real rows from offset; this controller
// computes the transform for skeleton placeholders.
//
// Render-layer model: at any given moment the rows layer holds exactly one
// contiguous window — the most recently fetched range. v1 keeps it simple: we
// don't preserve previously rendered rows outside the wanted range. The spacer
// holds total scroll height regardless of what's rendered, so users can scroll
// freely; their next paused frame will trigger the next fetch.
//
// Skeleton swap: we tag placeholder rows with `data-grid-skeleton="true"` so
// the next render pass can identify and remove them. The response HTML for a
// window arrives with real `data-grid-row-index` values and their own server-
// computed translateY, so insertion is just `innerHTML` (or idiomorph if
// available — Turbo 8+ vendors it, see design.md §7).
//
// Reads parent `grid` controller values (url, total, rowHeight) by re-declaring
// them on the same element — Stimulus values on a shared element are visible
// to all controllers. `buffer` is a grid-window-specific knob.
export default class GridWindowController extends Controller {
  static targets = ["viewport", "spacer", "rows"]

  static values = {
    url: String,
    total: Number,
    rowHeight: Number,
    buffer: { type: Number, default: 20 },
  }

  connect() {
    this._rafId = null
    this._inflightController = null
    this._inflightRange = null   // { offset, limit } currently being fetched
    this._renderedFirst = null   // inclusive index of first rendered row
    this._renderedLast = null    // inclusive index of last rendered row

    // Spacer holds total scroll height. Set once on connect; updated only on
    // total/rowHeight changes (filter/sort flows — phase 3+).
    if (this.hasSpacerTarget) {
      this.spacerTarget.style.height =
        `${this.totalValue * this.rowHeightValue}px`
    }

    // Initial range from current scroll position (typically 0). Fire the first
    // fetch synchronously so the user never sees a totally empty grid.
    this._tick()
  }

  disconnect() {
    if (this._rafId !== null) {
      cancelAnimationFrame(this._rafId)
      this._rafId = null
    }
    if (this._inflightController) {
      this._inflightController.abort()
      this._inflightController = null
      this._inflightRange = null
    }
  }

  // scroll -> grid-window#onScroll. Throttled via rAF so a fast scroll fires
  // the heavy math once per paint, not once per scroll event.
  onScroll() {
    if (this._rafId !== null) return
    this._rafId = requestAnimationFrame(() => {
      this._rafId = null
      this._tick()
    })
  }

  // One frame of work: compute the wanted range, dispatch the changed event,
  // and fetch if needed.
  _tick() {
    const { firstVisible, lastVisible, wantedFirst, wantedLast } =
      this._computeRange()

    this._dispatch("grid:window-changed", {
      firstVisible,
      lastVisible,
      total: this.totalValue,
    })

    if (this._needsFetch(wantedFirst, wantedLast)) {
      this._fetchWindow(wantedFirst, wantedLast)
    }
  }

  // Pure range computation. clientHeight = 0 (jsdom default, no layout) is
  // tolerated — the result is `firstVisible..firstVisible-1` (empty visible
  // range) and the buffer still pulls in rows around scrollTop.
  _computeRange() {
    const vp = this.viewportTarget
    const rh = this.rowHeightValue
    const total = this.totalValue
    const buffer = this.bufferValue

    const scrollTop = vp.scrollTop || 0
    const viewportH = vp.clientHeight || 0

    const firstVisible = Math.floor(scrollTop / rh)
    const lastVisible = Math.ceil((scrollTop + viewportH) / rh)
    const wantedFirst = Math.max(0, firstVisible - buffer)
    const wantedLast = Math.min(total - 1, lastVisible + buffer)

    return { firstVisible, lastVisible, wantedFirst, wantedLast }
  }

  // The wanted range needs a fetch if either edge falls outside the currently-
  // rendered range OR an in-flight fetch isn't going to satisfy it. The
  // in-flight check coalesces rapid scrolls within a single window's worth.
  _needsFetch(wantedFirst, wantedLast) {
    const inflight = this._inflightRange
    if (inflight) {
      const inflightLast = inflight.offset + inflight.limit - 1
      if (inflight.offset <= wantedFirst && inflightLast >= wantedLast) {
        return false
      }
    } else if (
      this._renderedFirst !== null &&
      this._renderedLast !== null &&
      this._renderedFirst <= wantedFirst &&
      this._renderedLast >= wantedLast
    ) {
      return false
    }
    return true
  }

  // Aborts any in-flight fetch, paints skeletons, and kicks off a new request.
  // Idempotent w.r.t. re-entry — calling this while one is in flight cancels
  // the previous and supersedes it. The abort is silent (the old fetch's
  // .catch path drops AbortError without dispatching).
  _fetchWindow(wantedFirst, wantedLast) {
    if (this._inflightController) {
      this._inflightController.abort()
      this._inflightController = null
      this._inflightRange = null
    }

    const offset = wantedFirst
    const limit = wantedLast - wantedFirst + 1

    // Optimistic skeletons so the user sees motion immediately. Replaces the
    // current rows layer wholesale — v1 is single-contiguous-window.
    this._renderSkeletons(offset, limit)

    const controller = new AbortController()
    this._inflightController = controller
    this._inflightRange = { offset, limit }

    const params = this._buildQueryParams(offset, limit)
    const url = `${this.urlValue}?${params.toString()}`

    fetch(url, {
      signal: controller.signal,
      credentials: "same-origin",
      headers: { Accept: "text/html" },
    })
      .then((response) => {
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`)
        }
        return response.text()
      })
      .then((html) => {
        // Stale-callback guard — a later fetch superseded us; bail out.
        if (this._inflightController !== controller) return
        this._inflightController = null
        this._inflightRange = null
        this._applyWindowHtml(html)
        this._renderedFirst = offset
        this._renderedLast = offset + limit - 1
        this._dispatch("grid:window-fetched", { offset, limit })
      })
      .catch((error) => {
        // Silent on abort — coalescing is normal, not an error condition.
        if (error && error.name === "AbortError") return
        if (this._inflightController === controller) {
          this._inflightController = null
          this._inflightRange = null
        }
        this._dispatch("grid:window-failed", {
          offset,
          limit,
          error: error && error.message ? error.message : String(error),
        })
      })
  }

  // Build URLSearchParams. v1 = offset+limit only; sort/filter coordination
  // arrives in phase 3+ via parent grid state. Subclasses or future grafts can
  // override this method to fold in additional state.
  _buildQueryParams(offset, limit) {
    const params = new URLSearchParams()
    params.set("offset", String(offset))
    params.set("limit", String(limit))
    return params
  }

  // Paint N skeleton rows positioned at their final transform so layout is
  // stable when the real rows arrive. Marked with data-grid-skeleton so a
  // future variant could distinguish them from real rows (debugging, tests).
  _renderSkeletons(offset, limit) {
    const rh = this.rowHeightValue
    const parts = []
    for (let i = 0; i < limit; i++) {
      const index = offset + i
      const top = index * rh
      parts.push(
        `<div class="st-grid__row st-grid__row--skeleton"` +
          ` role="row"` +
          ` aria-busy="true"` +
          ` data-grid-skeleton="true"` +
          ` data-grid-row-index="${index}"` +
          ` style="transform: translateY(${top}px)">` +
          `<div class="st-grid__cell">` +
          `<div class="skeleton-bar skeleton-bar--med"></div>` +
          `</div>` +
          `</div>`
      )
    }
    this.rowsTarget.innerHTML = parts.join("")
  }

  // Apply server HTML to the rows layer. Prefer Idiomorph (Turbo 8+ vendors
  // it) so future re-fetches of an overlapping window keep DOM identity for
  // unchanged rows; fall back to innerHTML so the gem doesn't hard-require
  // idiomorph in non-Turbo contexts.
  _applyWindowHtml(html) {
    const rowsEl = this.rowsTarget
    if (typeof window !== "undefined" && window.Idiomorph) {
      try {
        window.Idiomorph.morph(rowsEl, html, { morphStyle: "innerHTML" })
        return
      } catch (e) {
        // Defensive — if idiomorph chokes on a malformed window, don't take
        // the whole grid down. Fall through to innerHTML.
      }
    }
    rowsEl.innerHTML = html
  }

  // Mirrors grid_controller / grid_header_controller — leading underscore
  // avoids shadowing Stimulus's own Controller#dispatch (which auto-prefixes
  // the event name with the controller identifier).
  _dispatch(name, detail) {
    this.element.dispatchEvent(
      new CustomEvent(name, { bubbles: true, detail })
    )
  }
}
