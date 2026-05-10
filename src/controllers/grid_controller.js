import { Controller } from "@hotwired/stimulus"

// grid (root) — foundational controller. Holds shared values (url, total,
// rowHeight) for sibling controllers (grid-window, grid-selection, grid-header)
// to read off the same element. Owns the search input (debounced) and the
// public refresh() trigger. All cross-controller signaling is via bubbling
// CustomEvents from this.element. See design.md §3 and §5.
export default class GridController extends Controller {
  static values = {
    url: String,
    total: Number,
    rowHeight: Number,
  }

  connect() {
    this._searchDebounceId = null
  }

  disconnect() {
    if (this._searchDebounceId !== null) {
      clearTimeout(this._searchDebounceId)
      this._searchDebounceId = null
    }
  }

  // input -> grid#search. Debounced 300ms. Captures the current input value
  // synchronously so a later flush still emits the latest text.
  search(event) {
    const value = event.target.value
    if (this._searchDebounceId !== null) {
      clearTimeout(this._searchDebounceId)
    }
    this._searchDebounceId = setTimeout(() => {
      this._searchDebounceId = null
      this._dispatch("grid:search-changed", { value })
    }, 300)
  }

  // Public trigger for sibling controllers / external code to ask the grid to
  // re-broadcast its state (other controllers will subscribe and react).
  refresh() {
    this._dispatch("grid:state-changed", {})
  }

  // Private DRY helper. All grid events bubble from this.element. Named
  // `_dispatch` (not `dispatch`) so we don't shadow Stimulus's own
  // Controller#dispatch, which has different semantics (auto-prefixes the
  // event name with the controller identifier).
  _dispatch(name, detail) {
    this.element.dispatchEvent(
      new CustomEvent(name, { bubbles: true, detail })
    )
  }
}
