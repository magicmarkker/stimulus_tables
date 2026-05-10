import { Controller } from "@hotwired/stimulus"

// grid-header — owns the column header strip. Cycle 1 ships sort only;
// filter toggle, resize, and reorder land in later cycles. Listens with a
// single delegated click handler on the rowgroup root so adding/removing
// columns doesn't require rewiring per-cell handlers and the partial stays
// declarative-attribute-free. All cross-controller signaling bubbles up via
// CustomEvents from this.element. See design.md §5.
//
// Sort cycle (single-column for v1):
//   none / unsorted → ascending → descending → none
//   Emitted directions: "asc" → "desc" → null (null = remove the sort).
//
// Sortable columns are identified solely by the presence of an `aria-sort`
// attribute. Non-sortable columnheaders lack the attribute entirely and clicks
// on them are ignored.
export default class GridHeaderController extends Controller {
  connect() {
    this._onClick = this._handleClick.bind(this)
    this.element.addEventListener("click", this._onClick)
  }

  disconnect() {
    if (this._onClick) {
      this.element.removeEventListener("click", this._onClick)
      this._onClick = null
    }
  }

  // Delegated click handler. Resolves the click target up to the nearest
  // columnheader so clicks on the label / sort indicator / any inner span
  // route through the same logic as a click on the cell itself.
  _handleClick(event) {
    const header = event.target.closest('[role="columnheader"]')
    if (!header) return
    if (!this.element.contains(header)) return

    // Sortable iff the column carries an aria-sort attribute. Non-sortable
    // headers (no attr) are silently ignored — they may still host a filter
    // button or other inert controls in later cycles.
    if (!header.hasAttribute("aria-sort")) return

    const column = header.getAttribute("data-grid-column")
    const current = header.getAttribute("aria-sort")
    const direction = this._nextDirection(current)

    this._dispatch("grid:sort-changed", { column, direction })
  }

  // Pure cycling function. Anything that isn't "ascending" or "descending"
  // (including "none", missing values, or "other") starts a fresh ascending
  // sort — the ARIA-recommended behavior.
  _nextDirection(current) {
    if (current === "ascending") return "desc"
    if (current === "descending") return null
    return "asc"
  }

  // Private DRY helper. Mirrors grid_controller._dispatch — named with a
  // leading underscore to avoid shadowing Stimulus's own Controller#dispatch
  // (which auto-prefixes the event name with the controller identifier).
  _dispatch(name, detail) {
    this.element.dispatchEvent(
      new CustomEvent(name, { bubbles: true, detail })
    )
  }
}
