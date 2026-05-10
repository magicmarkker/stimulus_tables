import { Controller } from "@hotwired/stimulus"

// grid-chooser — column visibility toggling via a dropdown menu. The menu
// hosts a checkbox per column; flipping a checkbox sets/clears `display: none`
// on every cell carrying the matching `data-grid-column` (header AND body)
// inside this.element. State is held in the DOM (the checkboxes themselves
// and the inline style on the cells); no JS-side mirror to drift out of sync.
// See design.md §6.
//
// All cross-controller signaling bubbles up via CustomEvents from this.element:
//   - grid:column-visibility-changed { column, visible }
//   - grid:chooser-opened
//   - grid:chooser-closed
//
// Outside-click + Escape close the menu. Document-level listeners are wired
// only while the menu is open (and torn down on close / disconnect) so an
// invisible chooser doesn't pay the per-click cost.
export default class GridChooserController extends Controller {
  static targets = ["trigger", "menu"]

  connect() {
    this._onDocumentMousedown = this._handleDocumentMousedown.bind(this)
    this._onDocumentKeydown = this._handleDocumentKeydown.bind(this)
    this._documentListenersAttached = false

    // Normalise initial state so "open" / "closed" is always derivable from
    // the menu's `hidden` attribute. If a server render forgot to set it,
    // start closed.
    if (this.hasMenuTarget && !this.menuTarget.hasAttribute("hidden")) {
      this.menuTarget.hidden = true
    }
  }

  disconnect() {
    this._detachDocumentListeners()
  }

  // click -> grid-chooser#toggle. Flip the menu's hidden attr. We dispatch
  // open/close events and (de)attach the document listeners as a side-effect
  // of the new state.
  toggle() {
    if (!this.hasMenuTarget) return
    if (this.menuTarget.hidden) {
      this._open()
    } else {
      this._close()
    }
  }

  // change -> grid-chooser#toggleColumn. Reads the column key from the
  // checkbox's data-grid-chooser-column, derives visibility from the
  // checkbox's `checked` state, applies it to every matching cell in the
  // grid, and broadcasts the change.
  toggleColumn(event) {
    const cb = event.target
    const column = cb.dataset.gridChooserColumn
    if (!column) return
    const visible = cb.checked

    this._applyVisibility(column, visible)
    this._dispatch("grid:column-visibility-changed", { column, visible })
  }

  // ── Private ───────────────────────────────────────────────────────────

  _open() {
    this.menuTarget.hidden = false
    this._attachDocumentListeners()
    this._dispatch("grid:chooser-opened", {})
  }

  _close() {
    this.menuTarget.hidden = true
    this._detachDocumentListeners()
    this._dispatch("grid:chooser-closed", {})
  }

  // Walk every cell carrying the column's data-grid-column inside the grid
  // root and flip the inline display style. Header AND body cells share the
  // same attribute, so a single querySelectorAll covers both.
  _applyVisibility(column, visible) {
    const cells = this.element.querySelectorAll(
      `[data-grid-column="${column}"]`
    )
    for (const cell of cells) {
      if (visible) {
        cell.style.display = ""
      } else {
        cell.style.display = "none"
      }
    }
  }

  // Outside-click handler. Uses `mousedown` rather than `click` so we close
  // before the click's downstream side-effects (e.g. focusing an input that
  // would steal focus from a still-open menu). Clicks landing INSIDE the
  // menu or on the trigger are ignored — the trigger has its own toggle()
  // action that owns its lifecycle, and clicks inside the menu shouldn't
  // close it (the user is interacting with checkboxes / labels).
  _handleDocumentMousedown(event) {
    const target = event.target
    if (this.hasMenuTarget && this.menuTarget.contains(target)) return
    if (this.hasTriggerTarget && this.triggerTarget.contains(target)) return
    this._close()
  }

  _handleDocumentKeydown(event) {
    if (event.key === "Escape") {
      this._close()
    }
  }

  _attachDocumentListeners() {
    if (this._documentListenersAttached) return
    document.addEventListener("mousedown", this._onDocumentMousedown)
    document.addEventListener("keydown", this._onDocumentKeydown)
    this._documentListenersAttached = true
  }

  _detachDocumentListeners() {
    if (!this._documentListenersAttached) return
    document.removeEventListener("mousedown", this._onDocumentMousedown)
    document.removeEventListener("keydown", this._onDocumentKeydown)
    this._documentListenersAttached = false
  }

  // Mirrors the helper in grid_controller / grid_header_controller /
  // grid_selection_controller — underscore-prefixed so we don't shadow
  // Stimulus's own Controller#dispatch (which auto-prefixes the event name
  // with the controller identifier).
  _dispatch(name, detail) {
    this.element.dispatchEvent(
      new CustomEvent(name, { bubbles: true, detail })
    )
  }
}
