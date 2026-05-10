import { Controller } from "@hotwired/stimulus"

// grid-cell-edit — click-to-edit lifecycle for a single cell. v1 ships text
// input only; richer editors (date, select) land in later cycles. Mounted on
// the cell itself; `dblclick` swaps the cell's contents for an <input>,
// Enter/Tab save (PATCH/PUT), Escape cancels. All cross-controller signaling
// bubbles up via CustomEvents from this.element. See design.md §1.3, §4.4, §5.
//
// Failure UX (chosen over the alternative optimistic-rollback path): while a
// save is in flight the cell carries `.st-grid__cell--saving`. On 422 / 5xx /
// network error the editor stays open with the user's value so they can
// correct or retry — only success transitions the cell back to display mode
// with the new value.
export default class GridCellEditController extends Controller {
  static values = {
    url: String,
    method: { type: String, default: "patch" },
    field: String,
    originalValue: String,
    paramKey: { type: String, default: "" },
  }

  connect() {
    this._editing = false
    this._input = null
    this._onKeydown = null
  }

  disconnect() {
    // Best-effort teardown — if we got yanked mid-edit, drop the listener.
    if (this._input && this._onKeydown) {
      this._input.removeEventListener("keydown", this._onKeydown)
    }
    this._input = null
    this._onKeydown = null
    this._editing = false
  }

  // dblclick -> grid-cell-edit#start. Swaps the cell's contents for an
  // <input>, focuses + selects all. No-op if already editing so a stray
  // double-click doesn't blow away the user's typed-but-unsaved value.
  start() {
    if (this._editing) return

    const input = document.createElement("input")
    input.type = "text"
    input.className = "st-grid__editor"
    input.value = this.originalValueValue ?? ""

    this.element.replaceChildren(input)
    this.element.classList.add("st-grid__cell--editing")

    this._onKeydown = this._handleKeydown.bind(this)
    input.addEventListener("keydown", this._onKeydown)

    this._input = input
    this._editing = true

    // Focus + select-all so typing replaces the original value (the most
    // common edit intent).
    input.focus()
    input.select()

    this._dispatch("grid:cell-edit-started", { field: this.fieldValue })
  }

  // Public method (also fired by Enter / Tab keydown). No-op when not
  // currently editing — guards programmatic callers and keypress races.
  save() {
    if (!this._editing) return

    const value = this._input.value
    const payload = this._buildPayload(value)

    this.element.classList.add("st-grid__cell--saving")

    fetch(this.urlValue, {
      method: this.methodValue.toUpperCase(),
      headers: this._buildHeaders(),
      body: JSON.stringify(payload),
      credentials: "same-origin",
    })
      .then((response) => {
        if (response.ok) {
          this.element.classList.remove("st-grid__cell--saving")
          return response.text().then((text) => {
            this._done(value)
            this._dispatch("grid:cell-saved", {
              field: this.fieldValue,
              value,
              url: this.urlValue,
              response: text,
            })
          })
        }

        // Non-OK: parse a JSON message (best-effort) and keep the editor open.
        return response
          .json()
          .catch(() => ({}))
          .then((body) => {
            this.element.classList.remove("st-grid__cell--saving")
            this._dispatch("grid:cell-failed", {
              field: this.fieldValue,
              error: body && body.message ? body.message : `HTTP ${response.status}`,
              status: response.status,
            })
          })
      })
      .catch((err) => {
        this.element.classList.remove("st-grid__cell--saving")
        this._dispatch("grid:cell-failed", {
          field: this.fieldValue,
          error: err && err.message ? err.message : String(err),
          status: 0,
        })
      })
  }

  // Public method. Restores the original cell content, fires nothing on the
  // wire, dispatches the cancel event so consumers (toasts, focus managers)
  // can react.
  cancel() {
    if (!this._editing) return
    this._done(this.originalValueValue ?? "")
    this._dispatch("grid:cell-edit-cancelled", { field: this.fieldValue })
  }

  // Single keydown listener on the input — cheaper than three Stimulus
  // actions and keeps the DOM contract free of `data-action` clutter on the
  // dynamically-created input.
  _handleKeydown(event) {
    if (event.key === "Enter") {
      event.preventDefault()
      this.save()
    } else if (event.key === "Escape") {
      event.preventDefault()
      this.cancel()
    } else if (event.key === "Tab") {
      // Don't preventDefault — let focus advance naturally; consumer (or a
      // sibling controller) decides where focus goes next.
      this.save()
    }
  }

  // Tear down editor state and restore the cell to display the given value.
  // Idempotent: safe to call after a failed save short-circuited the unmount.
  _done(displayValue) {
    if (this._input && this._onKeydown) {
      this._input.removeEventListener("keydown", this._onKeydown)
    }
    this.element.classList.remove("st-grid__cell--editing")
    this.element.classList.remove("st-grid__cell--saving")
    this.element.textContent = displayValue
    this._input = null
    this._onKeydown = null
    this._editing = false
  }

  // Flat `{ [field]: value }` by default; wrapped under paramKey if supplied
  // for Rails-idiomatic strong params (`{ order: { total: "..." } }`).
  _buildPayload(value) {
    if (this.paramKeyValue) {
      return { [this.paramKeyValue]: { [this.fieldValue]: value } }
    }
    return { [this.fieldValue]: value }
  }

  _buildHeaders() {
    const headers = {
      "Content-Type": "application/json",
      "Accept": "text/vnd.turbo-stream.html, text/html",
    }
    const meta = document.head && document.head.querySelector('meta[name="csrf-token"]')
    if (meta && meta.getAttribute("content")) {
      headers["X-CSRF-Token"] = meta.getAttribute("content")
    }
    return headers
  }

  // Private DRY helper. Mirrors grid_controller._dispatch / grid_header. Named
  // with a leading underscore to avoid shadowing Stimulus's own
  // Controller#dispatch (which auto-prefixes the event name with the
  // controller identifier).
  _dispatch(name, detail) {
    this.element.dispatchEvent(
      new CustomEvent(name, { bubbles: true, detail })
    )
  }
}
