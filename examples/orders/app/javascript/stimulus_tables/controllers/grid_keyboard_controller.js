import { Controller } from "@hotwired/stimulus"

// grid-keyboard — ARIA grid pattern keyboard navigation. Mounts on the grid
// root (`.st-grid`) alongside `grid` and provides arrow-key navigation
// between body cells via "roving tabindex": at any time exactly one
// `[role="gridcell"]` carries `tabindex="0"`; all others carry `tabindex="-1"`.
// Arrow keys move both the focus and the tabindex; the grid root itself is
// `tabindex="0"` so Tab into the grid lands on the active cell.
//
// Scope: body cells only (column headers and filter cells live under their
// own controllers and are out of scope per design.md). Selection (Shift+arrow)
// and cell edit activation (F2) are deliberately not handled here — they are
// separate concerns owned by grid-selection / grid-cell-edit. This controller
// only emits semantic events the grid bus carries; sibling controllers react.
//
// Pattern reference: https://www.w3.org/WAI/ARIA/apg/patterns/grid/
//
// Cells and rows are looked up live on every navigation. Virtual scrolling
// (grid-window) can swap entire row windows in and out of the DOM between
// keystrokes, so caching a 2-D grid at connect time would go stale instantly.
// The cost is a couple of `querySelectorAll` calls per keypress — negligible
// compared to a layout/paint and well below human input cadence.
export default class GridKeyboardController extends Controller {
  static values = {
    pageSize: { type: Number, default: 10 },
    wrapRows: { type: Boolean, default: false },
  }

  connect() {
    this._activeCell = null
    this._onKeydown = this._handleKeydown.bind(this)
    this.element.addEventListener("keydown", this._onKeydown)

    // Roving tabindex setup: every body cell starts at -1, then we promote
    // the first cell (if any) to 0 so Tab into the grid lands somewhere
    // sensible. `_activeCell` mirrors which cell currently holds tabindex=0.
    const cells = this._allCells()
    cells.forEach((cell) => cell.setAttribute("tabindex", "-1"))
    if (cells.length > 0) {
      cells[0].setAttribute("tabindex", "0")
      this._activeCell = cells[0]
    }
  }

  disconnect() {
    if (this._onKeydown) {
      this.element.removeEventListener("keydown", this._onKeydown)
      this._onKeydown = null
    }
    this._activeCell = null
  }

  _handleKeydown(event) {
    const grid = this._getCells()
    if (grid.length === 0) return

    // Anchor navigation on whatever cell is actually focused right now —
    // this lets a user click into a cell and have arrows pick up from there
    // without needing the controller's internal `_activeCell` to stay in
    // perfect sync with the DOM. Fall back to `_activeCell` if nothing in
    // the grid is focused (e.g. focus is on the grid root after Tab-in).
    const focused = document.activeElement
    const anchor =
      focused && focused.getAttribute && focused.getAttribute("role") === "gridcell"
        ? focused
        : this._activeCell

    // If our anchor got evicted from the DOM (e.g. virt scroll dropped the
    // row), recover gracefully by snapping focus to the first cell on the
    // next keystroke rather than dropping keypresses on the floor.
    let position = this._findPosition(anchor, grid)
    if (!position) {
      this._activate(grid[0][0], grid)
      event.preventDefault()
      return
    }

    const { row, col } = position
    const lastRow = grid.length - 1
    const lastCol = grid[row].length - 1

    switch (event.key) {
      case "ArrowRight": {
        if (col < lastCol) {
          this._activate(grid[row][col + 1], grid)
        } else if (this.wrapRowsValue && row < lastRow) {
          this._activate(grid[row + 1][0], grid)
        } else {
          return // no movement, let default scroll be suppressed too
        }
        event.preventDefault()
        return
      }
      case "ArrowLeft": {
        if (col > 0) {
          this._activate(grid[row][col - 1], grid)
        } else if (this.wrapRowsValue && row > 0) {
          const prevRow = grid[row - 1]
          this._activate(prevRow[prevRow.length - 1], grid)
        } else {
          return
        }
        event.preventDefault()
        return
      }
      case "ArrowDown": {
        if (row < lastRow) {
          const target = this._cellAt(row + 1, col, grid)
          if (target) this._activate(target, grid)
        }
        event.preventDefault()
        return
      }
      case "ArrowUp": {
        if (row > 0) {
          const target = this._cellAt(row - 1, col, grid)
          if (target) this._activate(target, grid)
        }
        event.preventDefault()
        return
      }
      case "Home": {
        if (event.ctrlKey) {
          this._activate(grid[0][0], grid)
        } else {
          this._activate(grid[row][0], grid)
        }
        event.preventDefault()
        return
      }
      case "End": {
        if (event.ctrlKey) {
          const last = grid[lastRow]
          this._activate(last[last.length - 1], grid)
        } else {
          this._activate(grid[row][lastCol], grid)
        }
        event.preventDefault()
        return
      }
      case "PageDown": {
        // Clamp at the last row; preserve column where possible (fall back
        // to the rightmost cell of the target row if that row is shorter).
        const targetRow = Math.min(row + this.pageSizeValue, lastRow)
        const target = this._cellAt(targetRow, col, grid)
        if (target) this._activate(target, grid)
        event.preventDefault()
        return
      }
      case "PageUp": {
        const targetRow = Math.max(row - this.pageSizeValue, 0)
        const target = this._cellAt(targetRow, col, grid)
        if (target) this._activate(target, grid)
        event.preventDefault()
        return
      }
      case "Enter":
      case " ": {
        // Activation. Other controllers (grid-cell-edit, etc.) opt in via
        // listening for grid:cell-activated; we do not start editing here.
        const cell = this._activeCell
        const detail = this._cellDetail(cell, grid)
        this._dispatch("grid:cell-activated", detail)
        event.preventDefault()
        return
      }
      default:
        return
    }
  }

  // Move tabindex + focus to `cell`, fire grid:cell-focused. Idempotent: a
  // navigation that resolves to the already-active cell still re-emits the
  // event (callers can treat the stream as "user pressed an arrow") but does
  // not double-toggle tabindex.
  //
  // We aggressively reset every gridcell carrying tabindex=0 except the
  // target — covers the case where focus moved to a cell out-of-band (a
  // user click) and a stale tabindex=0 marker is sitting on a different
  // cell than `_activeCell` tracks.
  _activate(cell, grid) {
    if (!cell) return
    const stale = this.element.querySelectorAll('[role="gridcell"][tabindex="0"]')
    stale.forEach((c) => {
      if (c !== cell) c.setAttribute("tabindex", "-1")
    })
    cell.setAttribute("tabindex", "0")
    this._activeCell = cell
    cell.focus()
    this._dispatch("grid:cell-focused", this._cellDetail(cell, grid))
  }

  _cellDetail(cell, grid) {
    if (!cell) return { column: null, rowIndex: null, cell: null }
    const position = this._findPosition(cell, grid)
    return {
      column: cell.getAttribute("data-grid-column"),
      rowIndex: position ? position.row : null,
      cell,
    }
  }

  // Live 2-D snapshot of body cells. Body rows are `[role="row"]` elements
  // that are NOT inside a `[role="rowgroup"]` carrying the header role —
  // we exclude header/filter rows by filtering out any row whose first
  // gridcell is missing (header rows use role=columnheader, not gridcell).
  _getCells() {
    const rows = Array.from(this.element.querySelectorAll('[role="row"]'))
    return rows
      .map((row) => Array.from(row.querySelectorAll('[role="gridcell"]')))
      .filter((cells) => cells.length > 0)
  }

  // Flat list — used only at connect() to bulk-set tabindex=-1.
  _allCells() {
    return Array.from(this.element.querySelectorAll('[role="gridcell"]'))
  }

  _findPosition(cell, grid) {
    if (!cell) return null
    for (let r = 0; r < grid.length; r++) {
      const idx = grid[r].indexOf(cell)
      if (idx !== -1) return { row: r, col: idx }
    }
    return null
  }

  _cellAt(row, col, grid) {
    if (row < 0 || row >= grid.length) return null
    const cells = grid[row]
    if (cells.length === 0) return null
    // Clamp column to the row's bounds — defends against jagged virt-scroll
    // windows where a not-yet-hydrated row might render fewer cells.
    const c = Math.min(col, cells.length - 1)
    return cells[c] || null
  }

  // Private DRY helper. Mirrors grid_controller / grid_header / cell-edit —
  // named with a leading underscore so we don't shadow Stimulus's own
  // Controller#dispatch (which auto-prefixes the event with the identifier).
  _dispatch(name, detail) {
    this.element.dispatchEvent(
      new CustomEvent(name, { bubbles: true, detail })
    )
  }
}
