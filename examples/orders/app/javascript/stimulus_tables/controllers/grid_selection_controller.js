import { Controller } from "@hotwired/stimulus"

// grid-selection — owns row selection state for the grid. Critically, state
// lives in this controller (a Set<string> of row ids), NOT in the DOM:
// virtual scroll evicts row checkboxes when they leave the viewport, so any
// state stored on `<input type="checkbox">` would be lost on the next
// recycle. The DOM is treated as a write-target for visible rows; the Set
// is the source of truth. See design.md §1.4 and §3.
//
// Two selection modes:
//   - "explicit"        — N specific row ids the user picked
//   - "matching-filter" — "everything matching the current filter snapshot",
//                         resolved server-side (the snapshot is captured
//                         when selectAllMatching is invoked, so later filter
//                         tweaks don't change what the bulk action targets).
//
// Any explicit toggle while in "matching-filter" mode demotes back to
// "explicit" (the user has narrowed away from the implicit set).
export default class GridSelectionController extends Controller {
  static targets = ["bulkBar", "count", "selectAllLink"]

  static values = {
    mode: { type: String, default: "explicit" },
  }

  connect() {
    this._selectedIds = new Set()
    this._filterSnapshot = null

    // MutationObserver wires newly-added rows to the live state. Virtual
    // scroll inserts/removes [data-grid-row-id] subtrees as the viewport
    // moves; on each insertion we re-sync the affected checkbox.
    this._observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        for (const node of m.addedNodes) {
          if (node.nodeType !== 1) continue
          if (node.matches && node.matches("[data-grid-row-id]")) {
            this._syncRow(node)
          }
          if (node.querySelectorAll) {
            for (const row of node.querySelectorAll("[data-grid-row-id]")) {
              this._syncRow(row)
            }
          }
        }
      }
    })
    this._observer.observe(this.element, { childList: true, subtree: true })

    this._updateUI()
  }

  disconnect() {
    if (this._observer) {
      this._observer.disconnect()
      this._observer = null
    }
    this._selectedIds = null
    this._filterSnapshot = null
  }

  // change -> grid-selection#toggleRow. Reads the row id from the nearest
  // [data-grid-row-id] ancestor (we don't trust the checkbox to know its
  // own id — the partial may not put it there). Toggling demotes a
  // "matching-filter" selection back to "explicit" because the user has
  // departed from the implicit set.
  toggleRow(event) {
    const row = event.target.closest("[data-grid-row-id]")
    if (!row) return
    const id = row.dataset.gridRowId

    if (event.target.checked) {
      this._selectedIds.add(id)
    } else {
      this._selectedIds.delete(id)
    }

    if (this.modeValue === "matching-filter") {
      this.modeValue = "explicit"
      this._filterSnapshot = null
    }

    this._updateUI()
    this._emitSelectionChanged()
  }

  // change -> grid-selection#toggleAll. Header checkbox. By design this
  // only flips CURRENTLY-RENDERED rows; "all matching filters" is the
  // separate selectAllMatching action (server-resolved). If checked,
  // selects every visible row id; if unchecked, clears completely.
  toggleAll(event) {
    if (event.target.checked) {
      for (const row of this._renderedRows()) {
        this._selectedIds.add(row.dataset.gridRowId)
      }
    } else {
      this._selectedIds.clear()
    }

    // toggleAll is an explicit user gesture; even from matching-filter
    // mode it lands us back in explicit mode (the visible-row set is by
    // definition not the matching-filter set).
    if (this.modeValue === "matching-filter") {
      this.modeValue = "explicit"
      this._filterSnapshot = null
    }

    this._updateUI()
    this._emitSelectionChanged()
  }

  // click -> grid-selection#selectAllMatching. Promotes the selection to
  // the implicit "everything matching the current filter" set. Captures
  // a JSON-serialisable snapshot of the filter state so a later filter
  // edit doesn't silently change what the bulk action targets.
  selectAllMatching() {
    this.modeValue = "matching-filter"
    this._filterSnapshot = this._captureFilterSnapshot()
    this._updateUI()
    this._emitSelectionChanged()
  }

  // click -> grid-selection#clear. Reset everything.
  clear() {
    this._selectedIds.clear()
    if (this.modeValue === "matching-filter") {
      this.modeValue = "explicit"
    }
    this._filterSnapshot = null
    this._updateUI()
    this._emitSelectionChanged()
  }

  // click -> grid-selection#runBulkAction. Doesn't touch state — emits an
  // event with the full payload (action, ids when explicit, snapshot when
  // matching-filter, mode). The listener decides what to do (POST, confirm,
  // mutate UI, etc.).
  runBulkAction(event) {
    const action = event.params ? event.params.action : undefined
    this._dispatch("grid:bulk-action-requested", {
      action,
      ids: Array.from(this._selectedIds),
      mode: this.modeValue,
      filterSnapshot: this._filterSnapshot,
    })
  }

  // ── Private ───────────────────────────────────────────────────────────

  // Walks the DOM and writes the live state out: row checkbox checked
  // states, row --selected class, header indeterminate/checked state,
  // bulk bar visibility, count text, and select-all-link visibility.
  // Called after every state mutation; idempotent.
  _updateUI() {
    const size = this._selectedIds.size
    const rows = this._renderedRows()

    // Per-row sync: checkbox + selected class.
    let checkedVisible = 0
    for (const row of rows) {
      const id = row.dataset.gridRowId
      const isSelected = this._selectedIds.has(id)
      const cb = row.querySelector('input[type="checkbox"]')
      if (cb) cb.checked = isSelected
      row.classList.toggle("st-grid__row--selected", isSelected)
      if (isSelected) checkedVisible++
    }

    // Header checkbox: indeterminate (partial), checked (all visible),
    // or unchecked (none).
    const headerCb = this._headerCheckbox()
    if (headerCb) {
      if (rows.length > 0 && checkedVisible === rows.length) {
        headerCb.checked = true
        headerCb.indeterminate = false
      } else if (checkedVisible > 0) {
        headerCb.checked = false
        headerCb.indeterminate = true
      } else {
        headerCb.checked = false
        headerCb.indeterminate = false
      }
    }

    // Bulk bar: hidden iff selection empty.
    if (this.hasBulkBarTarget) {
      this.bulkBarTarget.hidden = size === 0
    }

    // Count text: shape depends on mode.
    if (this.hasCountTarget) {
      if (this.modeValue === "matching-filter") {
        this.countTarget.textContent = `All ${size} matching`
      } else {
        this.countTarget.textContent = `${size} selected`
      }
    }

    // Select-all-matching link: only useful while we're in explicit mode
    // AND have an active selection (no point promoting nothing).
    if (this.hasSelectAllLinkTarget) {
      const showLink = size > 0 && this.modeValue === "explicit"
      this.selectAllLinkTarget.hidden = !showLink
    }
  }

  // Sync a single row's checkbox + class to the live state. Called by
  // the MutationObserver when virt-scroll inserts a row.
  _syncRow(row) {
    const id = row.dataset.gridRowId
    const isSelected = this._selectedIds.has(id)
    const cb = row.querySelector('input[type="checkbox"]')
    if (cb) cb.checked = isSelected
    row.classList.toggle("st-grid__row--selected", isSelected)
    // Also re-evaluate the header checkbox state since the visible set
    // has changed.
    this._updateHeaderCheckbox()
  }

  _updateHeaderCheckbox() {
    const headerCb = this._headerCheckbox()
    if (!headerCb) return
    const rows = this._renderedRows()
    let checkedVisible = 0
    for (const row of rows) {
      if (this._selectedIds.has(row.dataset.gridRowId)) checkedVisible++
    }
    if (rows.length > 0 && checkedVisible === rows.length) {
      headerCb.checked = true
      headerCb.indeterminate = false
    } else if (checkedVisible > 0) {
      headerCb.checked = false
      headerCb.indeterminate = true
    } else {
      headerCb.checked = false
      headerCb.indeterminate = false
    }
  }

  _renderedRows() {
    return this.element.querySelectorAll("[data-grid-row-id]")
  }

  // The header checkbox is the one bound to toggleAll. Lookup is by
  // action attribute rather than position so the partial can move it
  // without breaking us.
  _headerCheckbox() {
    return this.element.querySelector(
      'input[type="checkbox"][data-action*="grid-selection#toggleAll"]'
    )
  }

  // Read whatever the grid root advertises as its filter state. The grid
  // controller stores it as `data-grid-filters-value` (Stimulus JSON value
  // convention). We parse it defensively — a missing or malformed value
  // becomes null, which is the documented snapshot for "no filters" or
  // "filters not advertised".
  _captureFilterSnapshot() {
    const raw = this.element.getAttribute("data-grid-filters-value")
    if (raw === null || raw === undefined || raw === "") return null
    try {
      return JSON.parse(raw)
    } catch (_e) {
      return null
    }
  }

  _emitSelectionChanged() {
    this._dispatch("grid:selection-changed", {
      ids: Array.from(this._selectedIds),
      mode: this.modeValue,
      count: this._selectedIds.size,
    })
  }

  // Mirrors grid_controller._dispatch / grid_header_controller._dispatch.
  // Underscore-prefixed so we don't shadow Stimulus's Controller#dispatch
  // (which auto-prefixes the event name with the controller identifier).
  _dispatch(name, detail) {
    this.element.dispatchEvent(
      new CustomEvent(name, { bubbles: true, detail })
    )
  }
}
