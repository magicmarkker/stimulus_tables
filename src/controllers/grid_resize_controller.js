import { Controller } from "@hotwired/stimulus"

// grid-resize — owns column resize via mouse drag on the per-header
// `.st-grid__resize-handle` spans. Split out from grid-header (design.md §5
// originally listed it there) so each controller has a single responsibility:
// header click semantics live in grid-header, drag-to-resize lives here.
//
// Mounts on the same `.st-grid__header` element as grid-header. Uses a single
// delegated mousedown listener on this.element (resize handles render once per
// columnheader; delegating means add/remove columns without rebinding).
//
// Drag lifecycle:
//   mousedown on .st-grid__resize-handle → capture startX + startWidth,
//     attach document mousemove + mouseup, mark body.st-grid--resizing.
//   mousemove → recompute width from delta (clamped to minWidth), apply to the
//     columnheader and every body cell with a matching data-grid-column.
//   mouseup → tear down listeners, drop the body class, dispatch a final
//     `grid:column-resized` CustomEvent.
//
// Cross-controller signaling: emits a single bubbling CustomEvent from
// this.element on drag end. No persistence here — that's the consumer's job.
// Mirrors the `_dispatch` helper from grid_controller / grid_header_controller.
//
// TODO(a11y): keyboard resize (ArrowLeft/Right by 8px, Home/End reset) is
// pending — handles need `tabindex="0"` in the partial first, and a "default
// width" source-of-truth for Home/End to read. Tracked separately.
export default class GridResizeController extends Controller {
  static values = {
    minWidth: { type: Number, default: 60 },
  }

  connect() {
    this._onMouseDown = this._handleMouseDown.bind(this)
    this._onMouseMove = this._handleMouseMove.bind(this)
    this._onMouseUp = this._handleMouseUp.bind(this)
    this.element.addEventListener("mousedown", this._onMouseDown)
    this._dragging = false
    this._startX = 0
    this._startWidth = 0
    this._currentWidth = 0
    this._column = null
    this._header = null
  }

  disconnect() {
    this.element.removeEventListener("mousedown", this._onMouseDown)
    // If we unmount mid-drag, make sure document listeners + body class don't
    // outlive the controller. _endDrag is safe to call when not dragging.
    this._endDrag({ dispatch: false })
    this._onMouseDown = null
    this._onMouseMove = null
    this._onMouseUp = null
  }

  // Delegated mousedown. Only handles cause a drag — clicks elsewhere on the
  // header (label, sort indicator, filter button) are someone else's problem.
  _handleMouseDown(event) {
    const handle = event.target.closest(".st-grid__resize-handle")
    if (!handle) return
    if (!this.element.contains(handle)) return

    const header = handle.closest('[role="columnheader"]')
    if (!header) return

    // Idempotent: a second mousedown without an intervening mouseup (shouldn't
    // happen with one mouse button, but tests + edge cases) shouldn't double-
    // bind document listeners. Clean up the in-flight drag first.
    if (this._dragging) {
      this._endDrag({ dispatch: false })
    }

    this._dragging = true
    this._startX = event.clientX
    this._startWidth = header.getBoundingClientRect().width
    this._currentWidth = this._startWidth
    this._column = header.dataset.gridColumn
    this._header = header

    document.addEventListener("mousemove", this._onMouseMove)
    document.addEventListener("mouseup", this._onMouseUp)
    document.body.classList.add("st-grid--resizing")

    // Stop the browser from starting a text selection while we drag.
    event.preventDefault()
  }

  _handleMouseMove(event) {
    if (!this._dragging) return
    const delta = event.clientX - this._startX
    const newWidth = Math.max(this.minWidthValue, this._startWidth + delta)
    this._applyWidth(newWidth)
  }

  _handleMouseUp() {
    if (!this._dragging) return
    this._endDrag({ dispatch: true })
  }

  // Single source of truth for drag teardown. `dispatch: true` emits the final
  // event (used for mouseup); `false` is for cleanup paths (disconnect mid-
  // drag, or a re-entrant mousedown) where we want listeners gone but no
  // spurious "resize finished" signal.
  _endDrag({ dispatch }) {
    const wasDragging = this._dragging
    const column = this._column
    const header = this._header

    document.removeEventListener("mousemove", this._onMouseMove)
    document.removeEventListener("mouseup", this._onMouseUp)
    document.body.classList.remove("st-grid--resizing")

    const width = this._currentWidth
    this._dragging = false
    this._startX = 0
    this._startWidth = 0
    this._currentWidth = 0
    this._column = null
    this._header = null

    if (dispatch && wasDragging && header) {
      // Use the last width we applied — `getBoundingClientRect()` would be
      // a re-measurement, but jsdom doesn't recompute layout from inline
      // styles and even in real browsers a synchronous read here would force
      // a reflow. The applied value IS the width.
      this._dispatch("grid:column-resized", { column, width })
    }
  }

  // Sync the columnheader and every matching body cell. We re-query body cells
  // each move (cheap relative to a paint, and rows can scroll into existence
  // virtualized between mousedown and mousemove).
  _applyWidth(width) {
    if (!this._header) return
    this._currentWidth = width
    const px = `${width}px`
    this._header.style.width = px

    // CSS.escape is missing in jsdom, and column names are simple identifiers
    // anyway. Escape `\` and `"` defensively so a hostile column name can't
    // break out of the attribute selector.
    const escaped = String(this._column).replace(/\\/g, "\\\\").replace(/"/g, '\\"')
    const selector = `[data-grid-column="${escaped}"]`
    document.querySelectorAll(selector).forEach((cell) => {
      if (cell === this._header) return
      cell.style.width = px
    })
  }

  // Mirrors grid_controller._dispatch — leading underscore avoids shadowing
  // Stimulus's Controller#dispatch (which auto-prefixes the identifier).
  _dispatch(name, detail) {
    this.element.dispatchEvent(
      new CustomEvent(name, { bubbles: true, detail })
    )
  }
}
