# stimulus-tables — Design Mockup

> Living design doc for the gem. Pin decisions here before they ossify in code.
> Last reviewed: 2026-05-09

---

## 1. Visual mockups

### 1.1 Default view (resting state)

```
┌─ Orders ─────────────────────────────────────────────────────────────────────┐
│  [search…]                                                  [+ New]   [⋯]   │
├──────┬──────────────────┬──────────┬─────────────┬──────────────────┬───────┤
│  ID  │ Name          ▲  │ Status   │      Total  │ Created          │       │
├──────┼──────────────────┼──────────┼─────────────┼──────────────────┼───────┤
│   1  │ Acme Corp        │ ● open   │   $1,240.00 │ 2026-05-01 14:32 │ ⋮     │
│   2  │ Beta Industries  │ ● paid   │     $382.50 │ 2026-05-01 09:14 │ ⋮     │
│   3  │ Gamma LLC        │ ○ draft  │      $90.00 │ 2026-04-30 18:02 │ ⋮     │
│   4  │ Delta Inc        │ ● open   │   $4,120.75 │ 2026-04-30 11:55 │ ⋮     │
│   5  │ Epsilon Co.      │ ● paid   │     $720.00 │ 2026-04-30 08:47 │ ⋮     │
│  … (virtual scroll — 48,307 more rows below)                               │
├──────┴──────────────────┴──────────┴─────────────┴──────────────────┴───────┤
│  Showing 1–80 of 48,312 · sorted by Name ↑                                  │
└─────────────────────────────────────────────────────────────────────────────┘
```

### 1.2 Filter row active

```
├──────┬──────────────────┬──────────┬─────────────┬──────────────────┬───────┤
│  ID  │ Name          ▲  │ Status   │      Total  │ Created          │       │
│      │ [acme______]     │ [open ▾] │ [> 100____] │ [from… to…]      │       │
├──────┼──────────────────┼──────────┼─────────────┼──────────────────┼───────┤
│   1  │ Acme Corp        │ ● open   │   $1,240.00 │ 2026-05-01 14:32 │ ⋮     │
│  17  │ Acme Subsidiary  │ ● open   │     $612.00 │ 2026-04-29 10:11 │ ⋮     │
```

Per-column input row sits beneath the header. Debounced 300ms; submits via Turbo
Frame replacement of the grid frame.

### 1.3 Inline cell edit

```
│   1  │ Acme Corp        │ ● open   │ ┌─────────┐ │ 2026-05-01 14:32 │ ⋮     │
│      │                  │          │ │1240.00 ▢│ │                  │       │
│   2  │ Beta Industries  │ ● paid   │ └─────────┘ │ 2026-05-01 09:14 │ ⋮     │
                                       ↑ Enter saves · Esc cancels · Tab → next
```

Editor floats over the cell (`position: absolute`, same coordinates). On save:
optimistic update, PATCH, replace row HTML with server response. On failure:
revert + error toast.

### 1.4 Selection + bulk action bar

```
├──────┬──────────────────┬──────────┬─────────────┬──────────────────┬───────┤
│ ☑ ID │ Name          ▲  │ Status   │      Total  │ Created          │       │
├──────┼──────────────────┼──────────┼─────────────┼──────────────────┼───────┤
│ ☑ 1  │ Acme Corp        │ ● open   │   $1,240.00 │ 2026-05-01 14:32 │ ⋮     │
│ ☑ 2  │ Beta Industries  │ ● paid   │     $382.50 │ 2026-05-01 09:14 │ ⋮     │
│ ☐ 3  │ Gamma LLC        │ ○ draft  │      $90.00 │ 2026-04-30 18:02 │ ⋮     │
│ ☑ 4  │ Delta Inc        │ ● open   │   $4,120.75 │ 2026-04-30 11:55 │ ⋮     │
├─────────────────────────────────────────────────────────────────────────────┤
│ ▌ 3 selected   [Select all 48,312 matching filters]                         │
│                [Export CSV]   [Delete]                          [✕ Clear]   │
└─────────────────────────────────────────────────────────────────────────────┘
```

"Select all matching" is **server-resolved** — the client sends the filter
state, the server applies the bulk action to the matching set. Critical for
virtual scroll: rows not in the DOM still need to be selectable.

### 1.5 Loading skeleton (mid-fetch row window)

```
│   1  │ Acme Corp        │ ● open   │   $1,240.00 │ 2026-05-01 14:32 │ ⋮     │
│   2  │ Beta Industries  │ ● paid   │     $382.50 │ 2026-05-01 09:14 │ ⋮     │
│ ▒▒▒  │ ▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒  │ ▒▒▒▒▒▒▒  │ ▒▒▒▒▒▒▒▒▒▒  │ ▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒ │  ⋮    │
│ ▒▒▒  │ ▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒  │ ▒▒▒▒▒▒▒  │ ▒▒▒▒▒▒▒▒▒▒  │ ▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒ │  ⋮    │
│ ▒▒▒  │ ▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒  │ ▒▒▒▒▒▒▒  │ ▒▒▒▒▒▒▒▒▒▒  │ ▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒ │  ⋮    │
```

Each placeholder row carries `data-grid-row-index` so when the response lands,
we replace by index, not by DOM position (idiomorph-friendly).

### 1.6 Empty state

```
├──────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│                        No orders match your filters.                         │
│                                                                              │
│                  [Clear filters]              [+ New order]                  │
│                                                                              │
└──────────────────────────────────────────────────────────────────────────────┘
```

Empty state markup is server-rendered into the rows region — the JS doesn't
own this. Customizable via `g.empty_state(partial: "...")`.

### 1.7 Window-fetch error

```
│ ⚠ Couldn't load rows 240–320.    [Retry]                                     │
```

Inline banner inside the affected window. Retry re-fires the same fetch with
the same params. Retains placeholder rows below so total scroll height is
unchanged.

---

## 2. Public Rails API

### 2.1 View

```erb
<%= grid_for @orders, url: orders_path do |g| %>
  <% g.column :id,         width: 80,  align: :right %>
  <% g.column :name,       sortable: true, filter: :text, resizable: true %>
  <% g.column :status,     component: OrderStatusBadge,
                           filter: { type: :select, options: Order::STATUSES } %>
  <% g.column :total,      format: :money, align: :right, sortable: true,
                           editable: { permit: -> { current_user.admin? } } %>
  <% g.column :created_at, format: :datetime, sortable: true,
                           filter: :date_range %>
  <% g.column :actions,    partial: "orders/row_actions" %>

  <% g.bulk_action :export, label: "Export CSV", icon: :download %>
  <% g.bulk_action :delete, label: "Delete",     confirm: true, danger: true %>
<% end %>
```

Column option surface (v1 — deliberately ~15, not 80):

| Option       | Type                          | Notes                                |
|--------------|-------------------------------|--------------------------------------|
| `width`      | Integer / `:auto`             | px, default 200                       |
| `min_width`  | Integer                       |                                       |
| `align`      | `:left` `:right` `:center`    |                                       |
| `sortable`   | Boolean                       | Server validates against allowlist    |
| `resizable`  | Boolean                       | Default true                          |
| `filter`     | Symbol / Hash                 | `:text :number :date_range :select`   |
| `format`     | Symbol                        | Built-ins: `:money :datetime :percent`|
| `component`  | ViewComponent class           | Receives row + column                 |
| `partial`    | String                        | Alternative to component              |
| `editable`   | Boolean / Hash                | Hash supports `permit:`, `editor:`    |
| `pinned`     | `:left` `:right`              | Phase 6                               |
| `header`     | String                        | Override label                        |
| `tooltip`    | String / Proc                 |                                       |
| `class`      | String / Proc                 | Cell CSS class                        |
| `data`       | Hash / Proc                   | `data-*` attributes on the cell       |

### 2.2 Controller

```ruby
class OrdersController < ApplicationController
  include StimulusTables::Grid

  grid_query_for :index, :rows do |scope|
    scope
      .sortable(:name, :total, :created_at)
      .filterable(:status, :total, :created_at)
      .searchable(:name, :email)
  end

  def index
    @orders = grid_query(Order.all)
    respond_with_grid @orders   # html / turbo_stream
  end

  def rows
    # Phase 3+: virtual scroll endpoint
    @orders = grid_query(Order.all).window(offset: params[:offset], limit: params[:limit])
    render partial: "orders/row", collection: @orders
  end
end
```

`grid_query_for` is a class macro that:

- whitelists sort columns (rejects unknown → 400)
- whitelists filter columns
- declares the search scope
- composes into a `StimulusTables::Query` value object the view layer reads

---

## 3. DOM structure

```html
<div class="st-grid"
     role="grid"
     aria-rowcount="48312"
     data-controller="grid grid-window grid-selection"
     data-grid-url-value="/orders/rows"
     data-grid-total-value="48312"
     data-grid-row-height-value="36"
     data-grid-buffer-value="20"
     data-grid-sort-value='[["name","asc"]]'
     data-grid-filters-value='{}'
     data-grid-window-fetched-value='[]'>

  <!-- ── Toolbar ──────────────────────────────────────────────── -->
  <div class="st-grid__toolbar">
    <input type="search" placeholder="Search…"
           data-action="input->grid#search"
           data-grid-target="searchInput">
    <div class="st-grid__toolbar-actions">…</div>
  </div>

  <!-- ── Header ──────────────────────────────────────────────── -->
  <div class="st-grid__header" role="rowgroup">
    <div class="st-grid__header-row" role="row">
      <div class="st-grid__cell st-grid__cell--header"
           role="columnheader"
           aria-sort="ascending"
           data-grid-target="header"
           data-grid-column="name"
           data-action="click->grid-header#toggleSort"
           style="width: 220px">
        <span class="st-grid__header-label">Name</span>
        <span class="st-grid__sort-indicator" aria-hidden="true">▲</span>
        <button class="st-grid__filter-toggle"
                data-action="click->grid-header#toggleFilter"
                aria-label="Filter Name">⌕</button>
        <span class="st-grid__resize-handle"
              data-action="mousedown->grid-header#startResize"
              aria-hidden="true"></span>
      </div>
      <!-- … other column headers … -->
    </div>
    <div class="st-grid__filter-row" role="row" hidden
         data-grid-target="filterRow">
      <div class="st-grid__cell st-grid__cell--filter">
        <input type="text"
               data-action="input->grid-header#filter"
               data-grid-column="name">
      </div>
      <!-- … other column filters … -->
    </div>
  </div>

  <!-- ── Viewport (the scroll container) ─────────────────────── -->
  <div class="st-grid__viewport"
       data-grid-target="viewport"
       data-action="scroll->grid-window#onScroll">

    <!-- Phantom spacer establishes total scroll height. -->
    <div class="st-grid__spacer"
         data-grid-target="spacer"
         style="height: 1739232px"
         aria-hidden="true"></div>

    <!-- Render layer holds only ~viewport+buffer rows. -->
    <div class="st-grid__rows"
         role="rowgroup"
         data-grid-target="rows">

      <div class="st-grid__row"
           role="row"
           aria-rowindex="313"
           data-grid-row-id="42"
           data-grid-row-index="312"
           style="transform: translateY(11232px)">
        <div class="st-grid__cell" role="gridcell"
             data-grid-column="id"
             style="width: 80px; text-align: right">42</div>
        <div class="st-grid__cell" role="gridcell"
             data-grid-column="name"
             data-controller="grid-cell-edit"
             data-grid-cell-edit-url-value="/orders/42"
             data-grid-cell-edit-field-value="name"
             data-action="dblclick->grid-cell-edit#start"
             style="width: 220px">Acme Corp</div>
        <!-- … other cells … -->
      </div>
      <!-- … other rows … -->
    </div>
  </div>

  <!-- ── Bulk action bar (hidden until selection) ─────────────── -->
  <div class="st-grid__bulk-bar"
       data-grid-target="bulkBar"
       hidden
       role="toolbar"
       aria-label="Bulk actions">
    <span data-grid-target="selectedCount">0 selected</span>
    <button data-action="click->grid-selection#selectAllMatching">
      Select all matching filters
    </button>
    <!-- … bulk action buttons … -->
    <button data-action="click->grid-selection#clear">✕ Clear</button>
  </div>

  <!-- ── Footer / status ──────────────────────────────────────── -->
  <div class="st-grid__footer">
    <span data-grid-target="status">Showing 1–80 of 48,312</span>
  </div>
</div>
```

### Key invariants

- **`role="grid"` not `<table>`.** Virtual scroll + sticky headers fight `<table>` semantics.
- **Spacer height = `total × rowHeight`.** Set once on full reload; updated on filter/sort.
- **Rows are absolute-positioned** via `transform: translateY(…)` (transforms are GPU-accelerated).
- **`aria-rowindex` is 1-based** (ARIA spec); `data-grid-row-index` is 0-based (us).
- **Every cell carries `data-grid-column`** — needed for filter/sort/edit dispatch.

---

## 4. Wire protocol

### 4.1 Endpoints

| Method | Path                      | Returns                        | When                                 |
|--------|---------------------------|--------------------------------|--------------------------------------|
| GET    | `/orders`                 | Full page (or grid frame)      | Initial load                         |
| GET    | `/orders?sort=…&filters[…]=…` | Turbo Frame replacement | Sort/filter/search change            |
| GET    | `/orders/rows?offset=&limit=` | HTML rows (no wrapper)  | Virtual scroll fetches a window      |
| PATCH  | `/orders/:id`             | Updated row HTML               | Inline cell edit                     |
| POST   | `/orders/bulk`            | Turbo Stream                   | Bulk action across selection / filter|

### 4.2 Sort/filter URL contract (locked)

```
?sort=name:asc,total:desc
?filters[status]=open
?filters[total][gte]=100
?filters[created_at][from]=2026-04-01&filters[created_at][to]=2026-04-30
?q=acme
?offset=300&limit=80
```

Encoded by JS, parsed by `StimulusTables::Query`. Decision once, change never —
every controller, partial, and Stimulus controller depends on it.

### 4.3 Row window response

`GET /orders/rows?offset=300&limit=80&sort=name:asc&filters[status]=open`

```html
<div class="st-grid__row" role="row"
     data-grid-row-id="412" data-grid-row-index="300"
     style="transform: translateY(10800px)">
  <div class="st-grid__cell" role="gridcell" …>412</div>
  …
</div>
<div class="st-grid__row" … data-grid-row-index="301" …>…</div>
…
```

The server computes the `translateY` (it knows the offset and row height). The
client doesn't need to recompute — just inserts the HTML into the rows layer
and lets idiomorph reconcile.

### 4.4 Cell edit response

`PATCH /orders/42` with body `{ "order": { "total": "1500.00" } }`

On success: `200` + the entire updated `<div class="st-grid__row" …>` (single
row HTML). Client idiomorphs it into place by `data-grid-row-id`.

On validation error: `422` + JSON `{ field: "total", message: "must be > 0" }`.
Client reverts the optimistic update, shows inline error.

---

## 5. Stimulus controller surface

```
grid (root)
  values:   url, total, rowHeight, buffer, sort, filters, search, windowFetched
  targets:  viewport, spacer, rows, bulkBar, selectedCount,
            status, header, filterRow, searchInput
  actions:  search, refresh
  emits:    grid:loaded, grid:state-changed

grid-window (virtualization)
  values:   bufferAbove, bufferBelow, requestTimeout
  reads:    parent grid values (url, total, rowHeight, buffer)
  actions:  onScroll
  internal: requestQueue, abortControllers, renderedRange
  emits:    grid:window-changed, grid:window-fetched, grid:window-failed

grid-header (sort / filter / resize / reorder)
  actions:  toggleSort, toggleFilter, filter, startResize, startReorder
  emits:    grid:sort-changed, grid:filter-changed, grid:column-resized,
            grid:column-reordered

grid-selection
  values:   ids (Set), mode ("explicit" | "matching-filter"), filterSnapshot
  actions:  toggle, selectAllMatching, clear, runBulkAction
  emits:    grid:selection-changed

grid-cell-edit
  values:   url, method, field, originalValue
  actions:  start, save, cancel, navigate (Tab/Enter)
  emits:    grid:cell-saved, grid:cell-failed
```

### Event bus convention

All cross-controller signaling goes through DOM CustomEvents bubbling from the
grid root. No direct controller references. This keeps the controllers
composable and testable in isolation.

```js
this.element.dispatchEvent(new CustomEvent("grid:state-changed", {
  bubbles: true,
  detail: { sort, filters, search }
}))
```

---

## 6. CSS theme tokens

Ship with CSS custom properties; users override on the `.st-grid` element.

```css
.st-grid {
  --st-grid-row-height: 36px;
  --st-grid-header-height: 40px;
  --st-grid-border: 1px solid #e5e7eb;
  --st-grid-row-hover-bg: #f9fafb;
  --st-grid-row-selected-bg: #eff6ff;
  --st-grid-cell-padding: 0 12px;
  --st-grid-font-size: 14px;
  --st-grid-font-family: ui-sans-serif, system-ui, sans-serif;
  --st-grid-sort-indicator-color: #6366f1;
  --st-grid-skeleton-color: #f3f4f6;
}
```

Visual style target: **modern minimal** — no gridlines between rows, hover
highlight, subtle column dividers in header only. Closer to Linear than to
AG-Grid's dense business look. Override-friendly for Tailwind users.

---

## 7. Open questions before phase 0

1. **Variable row heights?** v1 = fixed-height only (massively simplifies
   spacer math + scroll restoration). Variable heights = phase 9+ if ever.
2. **Server-side rendering of `translateY`?** Yes (above). Means JS row-height
   value must match server's. Lock it as a Rails config: `StimulusTables.row_height`.
3. **What scroll-restoration on Turbo back-nav?** Capture `scrollTop` + window
   range into history.state on navigation away; restore on back. Phase 3.
4. **Idiomorph dependency** — pin to Turbo 8+ rather than vendoring our own.
5. **Test rig** — Capybara + cuprite for system specs; vitest for JS unit
   tests on controllers (jsdom, simulate scroll events).
