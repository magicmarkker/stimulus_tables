# stimulus-tables

A Hotwire-native data grid for Rails. Stimulus + Turbo, server-driven,
virtual scrolling, no React.

> ⚠️ **Pre-0.1, under active development.** See [`design.md`](design.md) for
> the architectural target, [`preview.html`](preview.html) for the visual
> aesthetic.

## Status

| Phase | Status |
|---|---|
| 0 — Repo scaffold + tooling | ✅ |
| 1 — DSL, columns, static render | ✅ (rendering · root JS controller · CSS) |
| 2 — Sort / filter / paginate | ✅ (`Query` parser, `ControllerHelpers`, `grid-header` controller) |
| 3 — Virtual scrolling | ✅ (controller + partial wired) |
| 4 — Inline editing | ✅ (controller + partial wired) |
| 5 — Selection + bulk actions | 🟡 (controller ✅; checkbox column wiring left) |
| 6 — Column resize / reorder / chooser | ✅ (resize, reorder, chooser controllers + partial wired) |
| 7 — Custom cell renderers (ViewComponent + partial) | ✅ |
| 8 — CSV export | ✅ (`StimulusTables::CsvExport`) |
| 9 — A11y: keyboard nav, ARIA grid | ✅ (`grid-keyboard` controller + partial wired) |

**441 specs passing** (240 RSpec + 201 Vitest).

### Try it

```bash
cd examples/orders
bundle install
bin/rails db:prepare    # migrate + seed 250 orders
bin/dev                 # http://localhost:3000
```

### Format helpers (`format:` option on columns)

| Format       | Output            | Source                              |
|--------------|-------------------|-------------------------------------|
| `:money`     | `"$1,240.50"`     | `number_to_currency`                |
| `:date`      | `"May 9, 2026"`   | `strftime("%b %-d, %Y")`            |
| `:datetime`  | `"May 9, 2026 · 14:32"` | `strftime("%b %-d, %Y · %H:%M")` |
| `:percent`   | `"12.5%"`         | `number_to_percentage(precision: 1)`|

Nil values render as empty string. Non-coercible values fall back to `to_s` so a misformatted column doesn't crash the row render.

### Custom renderers

```erb
<% g.column :status, component: OrderStatusBadge %>
<% g.column :actions, partial: "orders/row_actions" %>
```

`component: SomeClass` instantiates with `row:` + `column:` kwargs and calls `render(component)` — works with ViewComponent or any object responding to `render_in(view_context)`. Component takes precedence over partial when both are set.

### Virtualized mode (phase 3)

```erb
<%= grid_for @orders_window, url: rows_orders_path,
                              total: Order.count,
                              virtualized: true,
                              viewport_height: 600 %>
```

Renders `.st-grid__viewport` + `.st-grid__spacer` + an empty rows layer. The `grid-window` Stimulus controller fetches the first window from `url` on connect, then refetches as the user scrolls.

---

## Installation

### Gem

```ruby
# Gemfile
gem "stimulus_tables"
```

### JavaScript (importmap or jsbundling)

```js
// app/javascript/application.js
import { Application } from "@hotwired/stimulus"
import { registerStimulusTables } from "@stimulus-tables/core"

const application = Application.start()
registerStimulusTables(application)
```

### CSS

```css
/* app/assets/stylesheets/application.css (Sprockets) */
*= require stimulus_tables
```

```js
// or in a JS-bundled app:
import "@stimulus-tables/core/stylesheets/stimulus_tables.css"
```

---

## Quick start

### View

```erb
<%= grid_for @orders, url: orders_path, title: "Orders" do |g| %>
  <% g.column :id,         width: 80,  align: :right %>
  <% g.column :name,       sortable: true, filter: :text %>
  <% g.column :status,     filter: :select %>
  <% g.column :total,      format: :money, align: :right, sortable: true %>
  <% g.column :created_at, sortable: true %>
<% end %>
```

### Controller

```ruby
class OrdersController < ApplicationController
  include StimulusTables::ControllerHelpers

  def index
    @orders = grid_query(
      Order.all,
      allowed_sorts:   %i[name total created_at],
      allowed_filters: %i[status total],
      search_with: ->(scope, q) { scope.where("name ILIKE ?", "%#{q}%") },
    )
  end
end
```

`grid_query` parses params via `StimulusTables::Query`, then chains `.order`,
`.where`, `.offset`, and `.limit` calls onto the scope. Returns the scope.

After the call, `current_grid_query` returns the parsed `Query` for use in the view:

```ruby
def index
  @orders = grid_query(Order.all, allowed_sorts: ..., allowed_filters: ...)
  @grid_query = current_grid_query
end
```

```erb
<%= grid_for @orders, url: orders_path,
                      sort:    @grid_query.sort,
                      filters: @grid_query.filters,
                      search:  @grid_query.search,
                      total:   @orders.total_count %>
```

#### Filter operators

`filters[col][op]=value` supports:

| Operator       | SQL                          |
|----------------|------------------------------|
| `eq` (default) | `col = ?`                    |
| `gte`, `from`  | `col >= ?`                   |
| `lte`, `to`    | `col <= ?`                   |
| `gt`           | `col > ?`                    |
| `lt`           | `col < ?`                    |

All values are passed parameterised — no string interpolation.

---

## Column DSL

`g.column :name, **options`

| Option       | Type                          | Default       | Notes                                    |
|--------------|-------------------------------|---------------|------------------------------------------|
| `header`     | String                        | humanized     | Override the displayed label              |
| `width`      | Integer                       | nil (auto)    | Pixels — also applied to body cells       |
| `min_width`  | Integer                       | nil           | Pixels                                    |
| `align`      | `:left` `:right` `:center`    | `:left`       | Currently informational; CSS uses class   |
| `sortable`   | Boolean                       | `false`       | Server validates against `allowed_sorts`  |
| `resizable`  | Boolean                       | `true`        |                                           |
| `editable`   | Boolean                       | `false`       | Click-to-edit (phase 4)                   |
| `filter`     | Symbol / Hash                 | nil           | `:text`, `:select`, etc.                  |
| `format`     | Symbol                        | nil           | Built-ins: `:money` (more coming)         |
| `component`  | ViewComponent class           | nil           | Custom cell renderer (phase 7)            |
| `partial`    | String                        | nil           | Custom cell partial (phase 7)             |

Column behaviour available via `value_for(row)`:

```ruby
column = StimulusTables::Column.new(:name)
column.value_for(order)  # => order.name
```

If a row doesn't expose the field, `NoMethodError` is propagated — fail loudly.

---

## Grid options

`grid_for(rows, **options) { |g| ... }`

| Option        | Required | Default     | Notes                                      |
|---------------|----------|-------------|--------------------------------------------|
| `url`         | yes      | —           | Endpoint the grid talks to                 |
| `total`       | no       | `rows.size` | Override for windowed/paginated rows       |
| `row_height`  | no       | 44          | Pixels — must match CSS `--st-grid-row-height` |
| `title`       | no       | nil         | Toolbar title                              |
| `sort`        | no       | `[]`        | `[[:name, :asc], ...]`                     |
| `filters`     | no       | `{}`        | `{ status: "open" }` or `{ total: { gte: 100 } }` |
| `search`      | no       | nil         | Initial quick-filter value                 |

---

## URL contract (locked)

All sort/filter/pagination state goes through these query params:

```
?sort=name:asc,total:desc
?filters[status]=open
?filters[total][gte]=100
?filters[created_at][from]=2026-04-01&filters[created_at][to]=2026-04-30
?q=acme
?offset=300&limit=80
```

Use `StimulusTables::Query.parse` to validate and normalise:

```ruby
query = StimulusTables::Query.parse(
  params,
  allowed_sorts:   %i[name total],
  allowed_filters: %i[status total],
)

query.sort     # => [[:name, :asc], [:total, :desc]]   (only allowed cols)
query.filters  # => { status: "open" }                  (only allowed cols)
query.search   # => "acme" or nil
query.offset   # => 0 (default) or Integer
query.limit    # => nil or Integer
query.rejected_sorts    # => names rejected by allowlist (for logging)
query.rejected_filters
```

Unknown columns or invalid directions are silently dropped from the active
query and recorded in `rejected_*` for instrumentation.

---

## Stimulus controllers

| Controller       | Status | Phase | Wired in partial |
|------------------|--------|-------|------------------|
| `grid`           | ✅     | 1     | yes (root)       |
| `grid-header`    | ✅     | 2     | yes (header)     |
| `grid-window`    | ✅     | 3     | yes (root, virtualized mode) |
| `grid-cell-edit` | ✅     | 4     | yes (per cell, when `editable:`) |
| `grid-selection` | ✅     | 5     | yes (root) — checkbox column TBD |
| `grid-resize`    | ✅     | 6     | yes (header)     |
| `grid-reorder`   | ✅     | 6     | yes (header) — `draggable="true"` on cells |
| `grid-keyboard`  | ✅     | 9     | yes (root)       |
| `grid-chooser`   | ✅     | 6     | bring-your-own toolbar widget |

All cross-controller signaling happens via bubbling `CustomEvent`s from the
grid root — no direct controller-to-controller references. Listen at any
ancestor:

```js
document.addEventListener("grid:sort-changed", (e) => {
  Turbo.visit(`?sort=${e.detail.column}:${e.detail.direction}`, { frame: "grid" })
})
```

### `grid` (root)

Attached to `<div class="st-grid">` automatically by the partial.

| Surface | Detail |
|---|---|
| Values  | `url: String`, `total: Number`, `rowHeight: Number` |
| Actions | `search` (debounced 300ms) |
| Methods | `refresh()` — re-broadcasts state |
| Events  | `grid:search-changed { value }`, `grid:state-changed` |

### `grid-header`

Attached to `<div class="st-grid__header">`. Delegates clicks on
columnheaders to a sort cycle.

| Surface | Detail |
|---|---|
| Sort cycle | none → asc → desc → none (removed) |
| Events  | `grid:sort-changed { column, direction }` — `direction` is `"asc"`, `"desc"`, or `null` |

Reads current state from each cell's `aria-sort` attribute — no separate state
to keep in sync. Non-sortable cells (no `aria-sort`) are ignored.

### `grid-window`

Virtual scrolling — fetches HTML row windows on demand as the user scrolls.

| Surface | Detail |
|---|---|
| Values  | `url`, `total: Number`, `rowHeight: Number`, `buffer: Number = 20` |
| Targets | `viewport` (the scroll container), `spacer` (phantom total height), `rows` (render layer) |
| Actions | `onScroll` (rAF-throttled) |
| Events  | `grid:window-changed { firstVisible, lastVisible, total }`, `grid:window-fetched { offset, limit }`, `grid:window-failed { offset, limit, error }` |

Skeleton rows are inserted immediately on a fetch start so the user sees
something while the request is in flight. Uses `idiomorph` (window-global) if
available; falls back to `innerHTML`. Aborts the in-flight fetch on rapid
scroll past.

### `grid-cell-edit`

Click-to-edit lifecycle for a single cell.

| Surface | Detail |
|---|---|
| Values  | `url`, `method` (default `"patch"`), `field`, `originalValue`, `paramKey` |
| Actions | `start` (typically `dblclick->grid-cell-edit#start`) |
| Methods | `save()`, `cancel()` |
| Keys    | Enter → save · Tab → save · Escape → cancel |
| Events  | `grid:cell-edit-started { field }`, `grid:cell-saved { field, value, url, response }`, `grid:cell-failed { field, error, status }`, `grid:cell-edit-cancelled { field }` |

Sends `Content-Type: application/json` + `Accept: text/vnd.turbo-stream.html, text/html`.
Includes `X-CSRF-Token` from the `<meta name="csrf-token">` tag if present. On
`422`, the editor stays open with the user's value so they can correct.

### `grid-selection`

Tracks selection state in JS (a `Set` of row IDs) — survives virtual scroll
because state isn't in the DOM. Promotes to "all matching filters" via
server-resolved bulk actions.

| Surface | Detail |
|---|---|
| Values  | `mode: String` (`"explicit"` or `"matching-filter"`) |
| Targets | `bulkBar`, `count`, `selectAllLink` |
| Actions | `toggleRow`, `toggleAll`, `selectAllMatching`, `clear`, `runBulkAction` |
| Events  | `grid:selection-changed { ids, mode, count }`, `grid:bulk-action-requested { action, ids, mode, filterSnapshot }` |

A `MutationObserver` re-syncs row checkboxes when `grid-window` inserts new
rows — so selection state never falls out of sync with the visible DOM.

### `grid-resize`

Mouse-drag column resize via the resize handles in the header.

| Surface | Detail |
|---|---|
| Values  | `minWidth: Number = 60` |
| Events  | `grid:column-resized { column, width }` |

Updates header AND every body cell with the matching `data-grid-column`. Toggles `body.classList "st-grid--resizing"` for cursor styling during drag.

### `grid-reorder`

Drag-and-drop column reorder using HTML5 native drag events. Optimistically swaps DOM positions so the user sees the reorder before the server round-trip.

| Surface | Detail |
|---|---|
| Values  | `swapBodies: Boolean = true` (toggle optimistic body-row swap) |
| Events  | `grid:column-reordered { column, before, position }` — `position` is `"before"` or `"after"` based on which half of the target the cursor was on |

Listen for the event to send the new order to the server.

### `grid-keyboard`

Implements the [ARIA grid keyboard pattern](https://www.w3.org/WAI/ARIA/apg/patterns/grid/) on body cells: roving tabindex, arrow-key navigation, Home/End, Ctrl+Home/End, PageUp/Down, Enter/Space activation.

| Surface | Detail |
|---|---|
| Values  | `pageSize: Number = 10`, `wrapRows: Boolean = false` |
| Events  | `grid:cell-focused { column, rowIndex, cell }`, `grid:cell-activated { column, rowIndex, cell }` |

Cells are discovered live on each keystroke — virt-scroll evictions are handled (falls back to `(0,0)` if the active cell disappears).

### `grid-chooser`

Column visibility toggle via a dropdown menu. Bring your own trigger button + checkbox menu in the toolbar.

| Surface | Detail |
|---|---|
| Targets | `trigger`, `menu` |
| Actions | `toggle`, `toggleColumn` |
| Events  | `grid:column-visibility-changed { column, visible }`, `grid:chooser-opened`, `grid:chooser-closed` |

Closes on outside click (mousedown, not click — pre-empts focus shifts) and Escape.

---

## Theming

Override CSS custom properties on `.st-grid`:

```css
.st-grid {
  --st-grid-row-height: 36px;
  --st-grid-accent: #10b981;
  --st-grid-row-hover-bg: #f0fdfa;
  --st-grid-radius: 4px;
}
```

Full token list in [`src/stylesheets/stimulus_tables.css`](src/stylesheets/stimulus_tables.css):

- **Geometry** — `--st-grid-row-height`, `--st-grid-header-height`, `--st-grid-cell-pad-x`, `--st-grid-radius`
- **Borders** — `--st-grid-border-color`, `--st-grid-border-color-soft`
- **Surfaces** — `--st-grid-bg`, `--st-grid-header-bg`, `--st-grid-row-hover-bg`, `--st-grid-row-selected-bg`
- **Text** — `--st-grid-color`, `--st-grid-color-muted`, `--st-grid-font-size`, `--st-grid-font-family`
- **Accent** — `--st-grid-accent` (sort indicator + focus rings)
- **Effects** — `--st-grid-shadow`, `--st-grid-skeleton-color`
- **Status pills** — per-status triplets, e.g. `--st-grid-status-paid-bg/-fg/-dot`,
  `--st-grid-status-open-*`, `--st-grid-status-draft-*`, `--st-grid-status-overdue-*`

### Components shipped

The CSS covers the full visual surface from [`preview.html`](preview.html):
toolbar (search, buttons), header (sort indicator, filter toggle, resize handle),
rows (hover, selected, skeleton/loading), inline editor, status pills, footer
+ pager, bulk action bar, empty state, window-fetch error banner, filter row,
custom checkboxes.

---

## Architecture

Built around three Ruby value objects:

- **`Column`** — name + options + `value_for(row)`
- **`Builder`** — column-collecting DSL handed to the `grid_for` block
- **`Grid`** — finalised render input: rows + columns + url/total/sort/filters

The `grid_for` helper is a one-liner over `Grid.build`:

```ruby
def grid_for(rows, **options, &block)
  grid = Grid.build(rows, **options, &block)
  render partial: "stimulus_tables/grid", locals: { grid: grid }
end
```

Rendering uses two ERB partials:

- `_grid.html.erb` — wrapper, toolbar, header, rows region, footer
- `_row.html.erb` — single row (also the wire format for phase 3's virtual-scroll endpoint)

JavaScript stays minimal: one Stimulus controller per concern, all communicating via bubbling CustomEvents from the grid root.

See [`design.md`](design.md) for the full architecture, DOM map, wire protocol, and decisions.

---

## Development

```bash
bundle install
npm install

bin/test       # Ruby (RSpec) — 240 specs
npm test       # JavaScript (Vitest) — 201 tests

open preview.html   # Visual aesthetic reference
```

Test layout:

```
spec/
├── spec_helper.rb              unit specs (no Rails boot — fast)
├── rails_helper.rb             integration specs (Rails + dummy app)
├── dummy/                      minimal Rails app for partial rendering
├── stimulus_tables/            unit specs per value object
└── integration/                ERB rendering specs

src/
├── controllers/                Stimulus controllers
│   └── *.test.js               co-located Vitest specs
└── stylesheets/                distributable CSS
```

## CSV export

```ruby
csv = StimulusTables::CsvExport.call(grid)
# => "Id,Name,Total\n1,Acme Corp,1240.5\n..."
```

Options: `headers: true` (default), `format_values: false` (default), `columns: [:name, :total]` (filter/reorder).

For streaming over `ActionController::Live`:

```ruby
StimulusTables::CsvExport.each_row(grid) do |line|
  response.stream.write(line)
end
```

## License

MIT — see [`MIT-LICENSE`](MIT-LICENSE).
