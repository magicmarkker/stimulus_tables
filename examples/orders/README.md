# Orders demo — stimulus-tables in 250 rows

A self-contained Rails 8 app that wires up `stimulus_tables` end-to-end:
sortable / filterable grid of orders, inline cell editing, custom status
badges, virtualized scrolling, bulk delete.

## Prerequisites

- Ruby 3.1+ (tested with 3.4.4)
- A working SQLite3 toolchain (the `sqlite3` gem builds native)
- Bundler (`gem install bundler` if missing)
- *No* Node toolchain required — JS is served via importmap, not bundled.

## Setup

From `examples/orders/`:

```sh
bundle install
bin/rails db:prepare         # create + migrate + seed (250 orders)
bin/dev                      # boots Puma on :3000
```

Then open <http://localhost:3000> — root redirects to `/orders`.

`bin/setup` does the bundle + db steps in one shot.

## Feature checklist

Open the URL and try each:

| Feature                | How to exercise                                      |
|------------------------|------------------------------------------------------|
| Sort                   | Click the `Name`, `Total`, or `Placed at` headers    |
| Filter (URL)           | `?filters[status]=paid` · `?filters[total][gte]=100000` |
| Search                 | Type into the toolbar input (debounced 300ms)        |
| Inline edit            | Double-click any cell in `Name`, `Status`, or `Total` |
| Custom cell renderer   | The `Status` column uses `_status_badge.html.erb`    |
| Status pill colors     | Tied to `--st-grid-status-{paid,open,draft,overdue}-*` tokens |
| Virtualized scrolling  | `?virt=1` — renders viewport + spacer; rows fetch via `grid-window` |
| Selection state        | Lives in `grid-selection`'s in-memory Set (no checkbox column shipped yet — see notes) |
| Bulk delete endpoint   | `POST /orders/bulk_destroy?ids[]=…` redirects with flash |
| Multi-sort URL         | `?sort=status:asc,total:desc`                        |

## Architecture

This demo loads the parent gem via `gem "stimulus_tables", path: "../.."`
in the `Gemfile`, so library changes show up here without re-bundling.

The Stimulus controllers were *copied* from `../../src/controllers/` into
`app/javascript/stimulus_tables/controllers/`. importmap-rails pins each
one (`pin_all_from`) so the re-export shim in `app/javascript/stimulus_tables.js`
can `import "stimulus_tables/controllers/grid_controller"` and have it
resolve through `/assets/…`. To resync after a library change, copy the
files in again — there's no build step.

The CSS is also a copy: `app/assets/stylesheets/stimulus_tables.css` is a
verbatim copy of `../../src/stylesheets/stimulus_tables.css`. Propshaft
fingerprints + serves it.

## Files of interest

- `app/views/orders/index.html.erb` — the `grid_for` call
- `app/views/orders/_status_badge.html.erb` — custom cell partial
- `app/controllers/orders_controller.rb` — `grid_query` + inline-edit `update` + `bulk_destroy`
- `config/importmap.rb` — JS pinning
- `db/seeds.rb` — 250 orders with weighted statuses + power-law totals

## Caveats / workarounds

- `StimulusTables::Query` checks `params[:filters].is_a?(Hash)`, but
  `ActionController::Parameters` is *not* a Hash. The controller passes
  `params: params.to_unsafe_h` to `grid_query` so nested filters
  round-trip. Upstream fix is to teach `Query` to accept any
  hash-quack-typed object.
- `selectable: true` is not yet a `Grid` option, so the index view doesn't
  pass it. The `grid-selection` Stimulus controller is wired in the gem's
  `_grid.html.erb` partial, but no checkbox column is rendered (per the
  parent README, Phase 5 ships the controller; the column wiring is
  upstream TBD). The bulk-delete endpoint exists and works once row IDs
  are POSTed to it.
- No tests in this app — the library tests cover the integration
  (RSpec + Vitest in the parent repo). This is a manual demo.

## Running with the local gem

The Gemfile uses `gem "stimulus_tables", path: "../.."`. If you copy this
demo somewhere else, change the path or replace it with a version pin.
