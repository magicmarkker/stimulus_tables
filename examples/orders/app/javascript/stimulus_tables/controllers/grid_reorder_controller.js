import { Controller } from "@hotwired/stimulus"

// grid-reorder — drag-to-reorder column headers via native HTML5 drag and
// drop. Mounts on the same `.st-grid__header` element as grid-header /
// grid-resize; each controller owns one interaction and they don't talk
// directly. See design.md §5 (controllers) and §6 (phase 6 reorder).
//
// Why HTML5 DnD (not pointer events): cleanest a11y story on desktop
// (browser-managed drag image, OS-level drop indicators, can drop into
// other grids/apps), and it works in jsdom for unit tests with manually-
// constructed DragEvent shims (see the test file).
//
// Drag lifecycle (all delegated to `this.element`):
//   dragstart on a [role="columnheader"]: stash the source column,
//     dataTransfer.setData("text/plain", column), effectAllowed = "move",
//     mark the source cell with .st-grid__cell--dragging.
//   dragover on any columnheader: preventDefault() so drop is permitted,
//     dropEffect = "move", paint .st-grid__cell--drop-target on the hover
//     target (clearing it from any prior target — only one at a time).
//   dragleave on a columnheader: clear .st-grid__cell--drop-target *only*
//     when truly leaving (relatedTarget is outside the cell). dragover
//     fires before dragleave when moving between children, so a naive
//     remove would flicker the indicator.
//   dragend on the source: tear down classes regardless of drop outcome
//     (handles drops outside, ESC cancellation, etc.).
//   drop on a columnheader: preventDefault(), determine source/target
//     and the position (left half = before, right half = after), do the
//     local optimistic DOM swap (header + every body row), and dispatch
//     `grid:column-reordered` for the consumer to persist.
//
// Optimistic local swap: the partial's column order is server-driven, so
// dispatching the event isn't enough — the user expects the reorder to be
// visible immediately. We move the source cell within the header row, and
// (when swapBodies is true) within every `[role="row"]` in the document.
// When the server re-renders / refetches, its order is authoritative and
// will overwrite ours.
export default class GridReorderController extends Controller {
  static values = {
    swapBodies: { type: Boolean, default: true },
  }

  connect() {
    this._onDragStart = this._handleDragStart.bind(this)
    this._onDragOver = this._handleDragOver.bind(this)
    this._onDragLeave = this._handleDragLeave.bind(this)
    this._onDragEnd = this._handleDragEnd.bind(this)
    this._onDrop = this._handleDrop.bind(this)

    this.element.addEventListener("dragstart", this._onDragStart)
    this.element.addEventListener("dragover", this._onDragOver)
    this.element.addEventListener("dragleave", this._onDragLeave)
    this.element.addEventListener("dragend", this._onDragEnd)
    this.element.addEventListener("drop", this._onDrop)

    this._draggedColumn = null
    this._sourceCell = null
  }

  disconnect() {
    this.element.removeEventListener("dragstart", this._onDragStart)
    this.element.removeEventListener("dragover", this._onDragOver)
    this.element.removeEventListener("dragleave", this._onDragLeave)
    this.element.removeEventListener("dragend", this._onDragEnd)
    this.element.removeEventListener("drop", this._onDrop)

    // Defensive cleanup in case we unmount mid-drag.
    this._clearDragClasses()
    this._draggedColumn = null
    this._sourceCell = null

    this._onDragStart = null
    this._onDragOver = null
    this._onDragLeave = null
    this._onDragEnd = null
    this._onDrop = null
  }

  _handleDragStart(event) {
    const header = this._headerFromEvent(event)
    if (!header) return

    const column = header.dataset.gridColumn
    if (!column) return

    this._draggedColumn = column
    this._sourceCell = header

    // dataTransfer can be null in some test environments — guard so the
    // controller still tracks state and the optimistic swap still works.
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = "move"
      try {
        event.dataTransfer.setData("text/plain", column)
      } catch (_e) {
        // Some browsers throw if setData is called outside dragstart; we're
        // inside dragstart, but jsdom mocks may not implement setData.
      }
    }

    header.classList.add("st-grid__cell--dragging")
  }

  _handleDragOver(event) {
    const header = this._headerFromEvent(event)
    if (!header) return

    // preventDefault is the magic incantation that says "this element accepts
    // a drop"; without it, drop never fires.
    event.preventDefault()

    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = "move"
    }

    // Only paint the drop indicator on a foreign cell — hovering the source
    // shouldn't suggest a self-drop.
    if (header === this._sourceCell) {
      this._clearDropTargets()
      return
    }

    this._clearDropTargets(header)
    header.classList.add("st-grid__cell--drop-target")
  }

  _handleDragLeave(event) {
    const header = this._headerFromEvent(event)
    if (!header) return

    // dragleave fires when the pointer crosses into a *child* of the cell
    // because of event bubbling semantics; only treat it as a real leave if
    // the relatedTarget is outside the cell entirely. Also handle the case
    // where relatedTarget is null (leaving the window).
    const related = event.relatedTarget
    if (related && header.contains(related)) return

    header.classList.remove("st-grid__cell--drop-target")
  }

  _handleDragEnd(_event) {
    // Fires on the source regardless of drop outcome (success, cancel,
    // dropped outside, ESC). Cleanup point of last resort.
    this._clearDragClasses()
    this._draggedColumn = null
    this._sourceCell = null
  }

  _handleDrop(event) {
    const target = this._headerFromEvent(event)
    if (!target) return

    event.preventDefault()

    const targetColumn = target.dataset.gridColumn
    const sourceColumn = this._draggedColumn

    // Idempotent: dropping onto self is a no-op (no event, no DOM moves).
    if (!sourceColumn || !targetColumn || sourceColumn === targetColumn) {
      this._clearDropTargets()
      return
    }

    const position = this._positionFromEvent(event, target)

    // Optimistic local swap: header first, then every body row. The
    // consumer of `grid:column-reordered` is responsible for persistence.
    this._reorderHeader(sourceColumn, targetColumn, position)
    if (this.swapBodiesValue) {
      this._reorderBodies(sourceColumn, targetColumn, position)
    }

    this._clearDropTargets()

    // `before` names the target column the source landed adjacent to —
    // semantics of "before"/"after" are encoded in `position`. Consumers
    // that only care about ordering can ignore `position` and just key on
    // (column, before).
    this._dispatch("grid:column-reordered", {
      column: sourceColumn,
      before: targetColumn,
      position,
    })
  }

  // Resolve the dispatched event up to its enclosing columnheader, scoped
  // to this controller's element so events from foreign drag sources that
  // happened to bubble through don't trigger us.
  _headerFromEvent(event) {
    const t = event.target
    if (!t || typeof t.closest !== "function") return null
    const header = t.closest('[role="columnheader"]')
    if (!header) return null
    if (!this.element.contains(header)) return null
    return header
  }

  // Cursor on left half of the target → drop *before*; right half → *after*.
  // Falls back to "before" if we don't have geometry (jsdom / synthetic
  // events without clientX or with a zero-width getBoundingClientRect).
  _positionFromEvent(event, target) {
    const rect =
      typeof target.getBoundingClientRect === "function"
        ? target.getBoundingClientRect()
        : null
    if (!rect || !rect.width) return "before"
    const clientX = typeof event.clientX === "number" ? event.clientX : rect.left
    const midpoint = rect.left + rect.width / 2
    return clientX < midpoint ? "before" : "after"
  }

  _reorderHeader(sourceColumn, targetColumn, position) {
    const headerRow = this.element.querySelector('[role="row"]')
    if (!headerRow) return
    this._moveCell(headerRow, sourceColumn, targetColumn, position)
  }

  // Body rows live outside this.element (under the viewport / rows region);
  // we walk the whole document and skip rows that don't have both cells.
  _reorderBodies(sourceColumn, targetColumn, position) {
    const rows = document.querySelectorAll('[role="row"]')
    rows.forEach((row) => {
      // Skip the header row — already handled by _reorderHeader. Identify it
      // by ancestor containment rather than role to keep the check cheap.
      if (this.element.contains(row)) return
      this._moveCell(row, sourceColumn, targetColumn, position)
    })
  }

  _moveCell(row, sourceColumn, targetColumn, position) {
    const sourceCell = row.querySelector(
      `[data-grid-column="${this._escapeAttr(sourceColumn)}"]`
    )
    const targetCell = row.querySelector(
      `[data-grid-column="${this._escapeAttr(targetColumn)}"]`
    )
    if (!sourceCell || !targetCell) return
    if (sourceCell === targetCell) return

    if (position === "after") {
      // insertBefore(node, targetCell.nextSibling) is the canonical "insert
      // after" — works even when nextSibling is null (appendChild semantics).
      targetCell.parentNode.insertBefore(sourceCell, targetCell.nextSibling)
    } else {
      targetCell.parentNode.insertBefore(sourceCell, targetCell)
    }
  }

  _clearDropTargets(except = null) {
    const cells = this.element.querySelectorAll(".st-grid__cell--drop-target")
    cells.forEach((cell) => {
      if (cell === except) return
      cell.classList.remove("st-grid__cell--drop-target")
    })
  }

  _clearDragClasses() {
    const dragging = this.element.querySelectorAll(".st-grid__cell--dragging")
    dragging.forEach((cell) => cell.classList.remove("st-grid__cell--dragging"))
    this._clearDropTargets()
  }

  // Minimal attribute-value escape for use inside an attribute selector.
  // We can't rely on CSS.escape (not available in jsdom), and column names
  // are constrained to identifier-ish characters by the Rails side anyway —
  // so escaping double-quote and backslash is sufficient defense.
  _escapeAttr(value) {
    return String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"')
  }

  // Mirrors grid_controller._dispatch — leading underscore avoids shadowing
  // Stimulus's Controller#dispatch (which auto-prefixes the identifier).
  _dispatch(name, detail) {
    this.element.dispatchEvent(
      new CustomEvent(name, { bubbles: true, detail })
    )
  }
}
