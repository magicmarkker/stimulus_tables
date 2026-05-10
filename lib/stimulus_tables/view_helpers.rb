module StimulusTables
  # View helpers exposed to all ActionView contexts via the engine initializer.
  #
  # Public surface (target — built incrementally):
  #   grid_for(rows, **options) { |g| ... }   — main entry, renders the grid partial
  #
  # Helpers below this comment are partial-internal — they exist to keep the
  # ERB declarative. If you find yourself writing branchy ERB, the answer is
  # usually a new helper here, not more `<% if %>`.
  module ViewHelpers
    # ── Public entry point ─────────────────────────────────────────

    # Renders a stimulus-tables grid for `rows`, configured by the block.
    #
    #   <%= grid_for @orders, url: orders_path do |g| %>
    #     <% g.column :name, sortable: true %>
    #     <% g.column :total, format: :money, align: :right %>
    #   <% end %>
    #
    # Required options:
    #   url:        endpoint the grid talks to (sort/filter/window fetches)
    # Optional:
    #   total:      explicit row count (defaults to rows.size)
    #   row_height: pixel height per row (defaults to 44)
    #   sort:       initial sort, [[col_name, :asc | :desc], ...]
    #   filters:    initial filters, { col_name => value }
    #   search:     initial quick-filter string
    def grid_for(rows, **options, &block)
      grid = Grid.build(rows, **options, &block)
      render partial: "stimulus_tables/grid", locals: { grid: grid }
    end

    # ── Header helpers ──────────────────────────────────────────────

    # ARIA sort attribute value for a column header.
    # Returns nil for non-sortable columns (no attribute should render).
    #   sortable, currently sorted asc  → "ascending"
    #   sortable, currently sorted desc → "descending"
    #   sortable, not currently sorted  → "none"
    #   not sortable                    → nil
    def aria_sort_for(column, grid)
      return nil unless column.sortable?

      case sort_direction_for(column, grid)
      when :asc  then "ascending"
      when :desc then "descending"
      else            "none"
      end
    end

    # Visual sort glyph (or nil when this column isn't currently the active sort).
    def sort_indicator_for(column, grid)
      case sort_direction_for(column, grid)
      when :asc  then "▲"
      when :desc then "▼"
      end
    end

    # ── Cell helpers ────────────────────────────────────────────────

    # Final display string for a cell: extracts via the column, then applies format.
    def cell_value_for(column, row)
      format_cell_value(column.value_for(row), column.format)
    end

    # Applies the column's `format:` option to a raw value.
    # Built-in formats target the most common needs; everything else is the
    # caller's responsibility (use a custom partial / component / helper).
    #
    # Nil → "" so blank cells render as blank, not the literal string "nil"
    # nor a stray "$0.00" from number_to_currency.
    #
    # TODO: i18n. The :date / :datetime strftime patterns and :percent /
    # :money helpers are US-style by design (24h time, "May 9, 2026", "$").
    # Localising means locale files + a way for apps to override the patterns
    # per-grid; out of scope for v1.
    def format_cell_value(value, format)
      return "" if value.nil?

      case format
      when :money    then number_to_currency(value)             # "$1,240.50"
      when :date     then format_date(value)                    # "May 9, 2026"
      when :datetime then format_datetime(value)                # "May 9, 2026 · 14:32"
      when :percent  then format_percent(value)                 # "12.5%"
      else                value
      end
    end

    # data-grid-row-id when the row exposes #id, nil otherwise. The tag helper
    # omits nil-valued data attrs, so non-AR rows just don't get the attribute.
    def grid_row_id_for(row)
      row.id if row.respond_to?(:id)
    end

    # Hash of data attributes for a body cell. Always includes
    # `data-grid-column`. For editable columns, also wires up
    # `grid-cell-edit` (Stimulus controller, dblclick action, value attrs).
    #
    # The edit URL resolves in priority order:
    #   1. column.cell_edit_url Proc, called with the row
    #   2. polymorphic_path(row), if available
    #   3. nil (the controller will no-op fetch to undefined; that's the
    #      app's bug, not ours — surface it loudly via the failed save UX)
    def cell_data_attrs(column, row)
      attrs = { grid_column: column.name }
      return attrs unless column.editable?

      attrs.merge!(
        controller: "grid-cell-edit",
        action: "#{column.cell_edit_trigger}->grid-cell-edit#start",
        grid_cell_edit_url_value: cell_edit_url_for(column, row),
        grid_cell_edit_field_value: column.name,
        grid_cell_edit_original_value_value: column.value_for(row).to_s,
      )
    end

    # Renders the per-column filter input (text / number / select / range).
    # Branches on `column.filter`:
    #   :text or true → text input
    #   :number       → number input
    #   :select       → select; options come from `filter[:options]` (Array)
    #   :date_range   → two date inputs with op="from"/"to"
    #   :number_range → two number inputs with op="gte"/"lte"
    def render_filter_input(column, grid)
      filter = column.filter
      type   = filter.is_a?(Hash) ? filter[:type] : filter

      case type
      when :select       then _filter_select(column, grid, Array(filter.is_a?(Hash) ? filter[:options] : []))
      when :date_range   then _filter_range(column, grid, type: "date",   ops: %i[from to])
      when :number_range then _filter_range(column, grid, type: "number", ops: %i[gte lte])
      when :number       then _filter_text(column, grid, type: "number")
      else                    _filter_text(column, grid, type: "text")
      end
    end

    # Render the cell content via component / partial / default in priority
    # order. Component takes precedence over partial when both are set —
    # components are the more structured (and typed) interface, so opting
    # into both is a configuration smell we resolve toward the component.
    #
    # Returns whatever `render` / `cell_value_for` returns (HTML-safe in the
    # real view stack).
    def render_cell(column, row)
      if column.component
        render(column.component.new(row: row, column: column))
      elsif column.partial
        render(partial: column.partial,
               locals: { row: row, column: column, value: column.value_for(row) })
      else
        cell_value_for(column, row)
      end
    end

    # ── Status helpers ──────────────────────────────────────────────

    # "Showing N of M · sorted by Col ↑" — the small print at the bottom.
    # Sort is read from grid.sort (multi-sort takes only the first for now).
    def grid_status_text(grid)
      parts = ["Showing #{grid.rows.size} of #{grid.total}"]
      if grid.sort.any?
        name, dir = grid.sort.first
        arrow = dir.to_sym == :asc ? "↑" : "↓"
        parts << "sorted by #{name.to_s.humanize} #{arrow}"
      end
      parts.join(" · ")
    end

    private

    # Looks up this column's direction in `grid.sort` ([[name, dir], ...]).
    # Returns the direction symbol (`:asc` / `:desc`) or nil.
    def sort_direction_for(column, grid)
      grid.sort.find { |name, _| name == column.name }&.last&.to_sym
    end

    def _filter_text(column, grid, type:)
      tag.input(
        type: type,
        class: "st-grid__filter-input",
        value: grid.filters[column.name] || grid.filters[column.name.to_s],
        data: { grid_column: column.name, action: "input->grid-header#filter" },
        aria: { label: "Filter #{column.header}" },
      )
    end

    def _filter_select(column, grid, options)
      current = (grid.filters[column.name] || grid.filters[column.name.to_s]).to_s
      tag.select(
        class: "st-grid__filter-select",
        data: { grid_column: column.name, action: "change->grid-header#filter" },
        aria: { label: "Filter #{column.header}" },
      ) do
        safe_join(
          [tag.option("All", value: "")] +
          options.map { |opt|
            tag.option(opt, value: opt, selected: (current == opt.to_s ? "selected" : nil))
          },
        )
      end
    end

    def _filter_range(column, grid, type:, ops:)
      values = grid.filters[column.name] || grid.filters[column.name.to_s] || {}
      tag.div(class: "st-grid__filter-range") do
        safe_join(ops.map { |op|
          tag.input(
            type: type,
            class: "st-grid__filter-input",
            value: values[op] || values[op.to_s],
            data: {
              grid_column: column.name,
              grid_filter_op: op,
              action: "input->grid-header#filter",
            },
            aria: { label: "Filter #{column.header} #{op}" },
          )
        })
      end
    end

    # "May 9, 2026" — `Date`, `Time`, `DateTime`, anything that strftimes.
    # Falls back to to_s for stragglers (strings, integers from a misaligned
    # column) so a misuse doesn't blow up the whole row render.
    def format_date(value)
      return value.to_s unless value.respond_to?(:strftime)

      value.strftime("%b %-d, %Y")
    end

    # "May 9, 2026 · 14:32" — 24-hour time, no seconds, no zone.
    def format_datetime(value)
      return value.to_s unless value.respond_to?(:strftime)

      value.strftime("%b %-d, %Y · %H:%M")
    end

    # "12.5%" — number_to_percentage with 1-decimal precision.
    # Non-numeric values (e.g. a string slipped through) fall back to to_s.
    def format_percent(value)
      return value.to_s unless value.is_a?(Numeric)

      number_to_percentage(value, precision: 1)
    end

    # Resolve the PATCH endpoint for an editable cell. Explicit Proc wins;
    # otherwise we try `polymorphic_path` (rescues so non-AR rows / missing
    # routes degrade to nil rather than blowing up the row render).
    def cell_edit_url_for(column, row)
      return column.cell_edit_url.call(row) if column.cell_edit_url.respond_to?(:call)

      polymorphic_path(row) rescue nil
    end
  end
end
